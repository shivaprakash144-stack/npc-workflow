import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { sql, ensureSchema } from "@/lib/db";
import { deriveOrderStatus, isValidMobile } from "@/lib/derive";
import { entry, parseHistory, jobChanges } from "@/lib/history";
import { sendOrderReadyWhatsApp, waConfigured } from "@/lib/whatsapp";
import { parseMoney, toNum, billTotals, billTypeLabel, inr, paymentStatusFor, checkDiscount } from "@/lib/payment";
import { reconcileJobStock, parseQty, toItemId } from "@/lib/inventory";
// Google Sheet sync now runs once a day via /api/cron/sheet-sync (see vercel.json)
// instead of on every save, to keep Neon network-transfer usage low.

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const q = sql();
    const rows = await q`SELECT * FROM jobs WHERE job_id=${params.jobId} AND branch=${sessionBranch(s)}`;
    if (!rows.length) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    return NextResponse.json({ job: rows[0] });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

export async function PATCH(req, { params }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const b = await req.json();
    if (!String(b.customer_name || "").trim()) return NextResponse.json({ error: "Customer name is required" }, { status: 400 });
    if (!isValidMobile(b.mobile)) return NextResponse.json({ error: "Mobile number must be exactly 10 digits" }, { status: 400 });
    if (String(b.work_file_link || "").length > 200) return NextResponse.json({ error: "Working file location link must be under 200 characters" }, { status: 400 });

    const q = sql();
    const rows = await q`SELECT * FROM jobs WHERE job_id=${params.jobId} AND branch=${sessionBranch(s)}`;
    if (!rows.length) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const oldJ = rows[0];

    // Cancel / reactivate: admin and manager only
    const wasCancelled = oldJ.order_status === "Cancelled";
    const wantCancelled = !!b.cancelled;
    if (wantCancelled !== wasCancelled && !["owner", "manager"].includes(s.role)) {
      return NextResponse.json({ error: "Only the admin or manager can cancel or reactivate a job" }, { status: 403 });
    }

    const newTotal = b.total_amount === undefined ? parseMoney(oldJ.total_amount) : parseMoney(b.total_amount);
    if (Number.isNaN(newTotal)) return NextResponse.json({ error: "Total amount must be a number (up to 2 decimals)" }, { status: 400 });
    const billType = b.bill_type === undefined ? (oldJ.bill_type || "Non-GST") : (b.bill_type === "GST" ? "GST" : "Non-GST");
    const newDiscount = b.discount === undefined ? toNum(oldJ.discount) : (parseMoney(b.discount) ?? 0);
    const badDiscount = checkDiscount(newTotal, newDiscount);
    if (badDiscount) return NextResponse.json({ error: badDiscount }, { status: 400 });
    const newBill = { total_amount: newTotal, discount: newDiscount, bill_type: billType };
    const { grand } = billTotals(newBill);
    if (newTotal !== null && grand + 0.001 < toNum(oldJ.advance_paid)) {
      return NextResponse.json({ error: `Bill total (${inr(grand)}) cannot be less than the ${inr(oldJ.advance_paid)} already received` }, { status: 400 });
    }
    // Payment done is automatic. Only recalculated when the bill amount changes, so older
    // jobs that were marked paid by hand are not disturbed by an unrelated edit.
    const billChanged = newTotal !== parseMoney(oldJ.total_amount) || newDiscount !== toNum(oldJ.discount) || billType !== (oldJ.bill_type || "Non-GST");
    const paidByHand = oldJ.payment_status === "Yes" && toNum(oldJ.advance_paid) === 0 && paymentStatusFor(oldJ, 0) !== "Yes";
    const payment = billChanged && !paidByHand ? paymentStatusFor(newBill, oldJ.advance_paid) : (oldJ.payment_status || "No");
    const orderStatus = wantCancelled ? "Cancelled" : deriveOrderStatus(b);
    const reviewDone = typeof b.review_done === "boolean" ? b.review_done : !!oldJ.review_done;
    const prodComplete = typeof b.production_complete === "boolean" ? b.production_complete : !!oldJ.production_complete;
    const designRequired = b.design_required === "Yes" ? "Yes" : "No";
    const cancelReason = wantCancelled ? String(b.cancel_reason || oldJ.cancel_reason || "").trim() : "";

    // Delivery date can only be changed by admin or manager.
    // For other roles the old date is kept and the save still succeeds,
    // so statuses are always auto-captured.
    const toYMD = (v) => {
      if (!v) return "";
      const d = new Date(v);
      return isNaN(d.getTime()) ? String(v).slice(0, 10) : d.toISOString().slice(0, 10);
    };
    const oldDate = toYMD(oldJ.delivery_date);
    let newDate = toYMD(b.delivery_date);
    if (oldDate !== newDate && !["owner", "manager"].includes(s.role)) {
      newDate = oldDate; // ignore the change instead of blocking the save
    }

    const history = parseHistory(oldJ.history);
    const changes = jobChanges(oldJ, { ...b, payment_status: payment, design_required: designRequired }, orderStatus);
    for (const c of changes) history.push(entry(s.user, c));
    if (newTotal !== parseMoney(oldJ.total_amount)) history.push(entry(s.user, `Total amount: ${parseMoney(oldJ.total_amount) === null ? "—" : inr(parseMoney(oldJ.total_amount))} → ${newTotal === null ? "—" : inr(newTotal)}`));
    if (newDiscount !== toNum(oldJ.discount)) history.push(entry(s.user, `Discount: ${inr(toNum(oldJ.discount))} → ${inr(newDiscount)}`));
    if (billType !== (oldJ.bill_type || "Non-GST")) history.push(entry(s.user, `Bill type: ${billTypeLabel(oldJ.bill_type)} → ${billTypeLabel(billType)}`));
    if (b.cancelled && oldJ.order_status !== "Cancelled") history.push(entry(s.user, `Job cancelled${cancelReason ? " — " + cancelReason : ""}`));
    if (!b.cancelled && oldJ.order_status === "Cancelled") history.push(entry(s.user, "Job reactivated"));
    if (prodComplete !== !!oldJ.production_complete) {
      history.push(entry(s.user, prodComplete ? "Marked complete (removed from production)" : "Reopened in production"));
    }
    if (reviewDone !== !!oldJ.review_done) {
      history.push(entry(s.user, reviewDone ? "Google review completed ✓" : "Google review unmarked"));
    }
    if (oldDate !== newDate) {
      history.push(entry(s.user, `Delivery date: ${oldDate || "—"} → ${newDate || "—"}`));
    }

    // Inventory: keep stock in step with this job card.
    // Callers that don't send inv_item_id / quantity (e.g. the Jobs-list "Complete" button)
    // leave the existing selection alone. A cancelled job gives its stock back.
    const invItemId = b.inv_item_id !== undefined ? toItemId(b.inv_item_id) : toItemId(oldJ.inv_item_id);
    const invQty = wantCancelled ? 0 : parseQty(b.quantity !== undefined ? b.quantity : oldJ.quantity);
    let invApplied = { itemId: toItemId(oldJ.inv_applied_item_id), qty: Number(oldJ.inv_applied_qty) || 0 };
    try {
      const r = await reconcileJobStock(q, invApplied, { itemId: invItemId, qty: invQty });
      invApplied = r.applied;
      for (const t of r.entries) history.push(entry("system", t));
    } catch {
      history.push(entry("system", "Inventory update failed — check the balance in Inventory"));
    }

    // Auto WhatsApp when the job just became Ready
    if (orderStatus === "Ready" && oldJ.order_status !== "Ready" && waConfigured()) {
      const wa = await sendOrderReadyWhatsApp({
        mobile: b.mobile, customerName: b.customer_name, jobId: params.jobId, product: b.product_category,
      });
      history.push(entry("system", wa.ok
        ? `WhatsApp sent automatically to +91 ${String(b.mobile).trim()} (order ready)`
        : `WhatsApp auto-send failed: ${wa.detail || "unknown"} — use the manual button`));
    }

    await q`UPDATE jobs SET
      customer_name=${b.customer_name.trim()}, mobile=${String(b.mobile).trim()},
      product_category=${String(b.product_category || "").trim()}, product_type=${b.product_type || ""}, size_material=${b.size_material || ""}, quantity=${b.quantity || ""},
      payment_status=${payment},
      total_amount=${newTotal}, discount=${newDiscount}, bill_type=${billType},
      delivery_date=${newDate || null}, priority=${b.priority || "Normal"},
      order_status=${orderStatus},
      designer_name=${b.designer_name || ""}, design_status=${b.design_status || ""},
      design_required=${designRequired},
      machine_type=${b.machine_type || ""}, work_type=${b.work_type || ""}, production_status=${b.production_status || ""},
      production_unit=${b.production_unit || ""},
      cancel_reason=${cancelReason},
      work_file_link=${String(b.work_file_link || "").trim().slice(0, 200)},
      delivery_status=${b.delivery_status || ""},
      production_complete=${prodComplete},
      inv_item_id=${invItemId}, inv_applied_item_id=${invApplied.itemId}, inv_applied_qty=${invApplied.qty},
      review_done=${reviewDone},
      notes=${b.notes || ""},
      history=${JSON.stringify(history)},
      updated_at=now()
      WHERE job_id=${params.jobId}`;
    return NextResponse.json({
      ok: true, order_status: orderStatus, payment_status: payment, history,
      total_amount: newTotal, discount: newDiscount, bill_type: billType,
      inv_item_id: invItemId, inv_applied_item_id: invApplied.itemId, inv_applied_qty: invApplied.qty,
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
