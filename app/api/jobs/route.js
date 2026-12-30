import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { checkPayment } from "@/lib/payment";
import { recordPayment } from "@/lib/paymentsServer";
import { ownProofId } from "@/lib/proofs";
import { sql, ensureSchema, nextJobId } from "@/lib/db";
import { isValidMobile } from "@/lib/derive";
import { entry } from "@/lib/history";
import { reconcileJobStock, parseQty, toItemId } from "@/lib/inventory";
// Google Sheet sync now runs once a day via /api/cron/sheet-sync (see vercel.json)
// instead of on every save, to keep Neon network-transfer usage low.

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const q = sql();
    const jobs = await q`SELECT job_id, enquiry_id, customer_name, mobile, product_category, product_type, size_material, quantity, payment_status, total_amount, discount, bill_type, advance_paid, payment_mode, payment_ref, order_date, delivery_date, priority, order_status, design_status, designer_name, design_required, production_unit, machine_type, production_status, delivery_status, work_type, production_complete, review_done, cancel_reason, notes, branch, created_at, updated_at FROM jobs WHERE branch=${sessionBranch(s)} ORDER BY created_at DESC`;
    return NextResponse.json({ jobs, syncedAt: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

export async function POST(req) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const b = await req.json();
    if (!String(b.customer_name || "").trim()) return NextResponse.json({ error: "Customer name is required" }, { status: 400 });
    if (!isValidMobile(b.mobile)) return NextResponse.json({ error: "Mobile number must be exactly 10 digits" }, { status: 400 });
    if (!String(b.product_category || "").trim()) return NextResponse.json({ error: "Product category is required" }, { status: 400 });
    if (!String(b.quantity || "").trim()) return NextResponse.json({ error: "Quantity is required" }, { status: 400 });
    if (!String(b.delivery_date || "").trim()) return NextResponse.json({ error: "Delivery date is required" }, { status: 400 });

    const pay = checkPayment(b);
    if (pay.error) return NextResponse.json({ error: pay.error }, { status: 400 });
    const invItemId = toItemId(b.inv_item_id);
    const proofId = await ownProofId(sql(), b.proof_id, sessionBranch(s));
    const historyList = [entry(s.user, "Job created")];
    const q = sql();
    for (let attempt = 0; attempt < 3; attempt++) {
      const id = await nextJobId(q, sessionBranch(s));
      try {
        await q`INSERT INTO jobs (job_id, enquiry_id, customer_name, mobile, product_category, product_type, size_material, quantity, payment_status, total_amount, discount, bill_type, delivery_date, priority, order_status, work_type, designer_name, design_required, production_unit, notes, history, production_complete, inv_item_id, branch)
          VALUES (${id}, ${b.enquiry_id || ""}, ${b.customer_name.trim()}, ${String(b.mobile).trim()}, ${String(b.product_category || "").trim()}, ${b.product_type || ""}, ${b.size_material || ""}, ${b.quantity}, 'No', ${pay.total}, ${pay.discount}, ${pay.billType}, ${b.delivery_date}, ${b.priority || "Normal"}, 'Design Pending', ${b.work_type || ""}, ${b.designer_name || ""}, ${b.design_required || "No"}, ${b.production_unit || ""}, ${b.notes || ""}, ${JSON.stringify(historyList)}, false, ${invItemId}, ${sessionBranch(s)})`;
        if (b.enquiry_id) {
          await q`UPDATE enquiries SET status='Confirmed' WHERE enquiry_id=${b.enquiry_id} AND branch=${sessionBranch(s)}`;
        }
        // Take the job's quantity out of the chosen inventory item
        if (invItemId) {
          try {
            const r = await reconcileJobStock(q, { itemId: null, qty: 0 }, { itemId: invItemId, qty: parseQty(b.quantity) }, { jobId: id, user: s.user });
            for (const t of r.entries) historyList.push(entry("system", t));
            await q`UPDATE jobs SET inv_applied_item_id=${r.applied.itemId}, inv_applied_qty=${r.applied.qty}, history=${JSON.stringify(historyList)} WHERE job_id=${id}`;
          } catch {
            // The job is saved; stock can be corrected from Inventory if this ever fails
          }
        }
        // Optional first payment (advance) entered with the job card
        if ((pay.advance || 0) > 0) {
          try {
            await recordPayment(q, id, { amount: pay.advance, mode: pay.mode, ref: pay.ref, note: pay.note, user: s.user, proofId });
          } catch {
            // The job is saved; the payment can be added again from the job card
          }
        }
        return NextResponse.json({ ok: true, job_id: id });
      } catch (err) {
        if (!String(err.message).includes("duplicate")) throw err;
      }
    }
    return NextResponse.json({ error: "Could not allocate a Job ID. Try again" }, { status: 500 });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
