// Server-side payment ledger: record / reverse a payment and keep the job's totals,
// payment status, activity log and the WhatsApp receipt in step.
import { randomBytes } from "crypto";
import { entry, parseHistory } from "./history";
import { balanceOf, inr, paymentStatusFor, planBillChange } from "./payment";
import { sendPaymentReceiptWhatsApp, waConfigured } from "./whatsapp";

export async function listPayments(q, jobId) {
  return q`SELECT id, amount, mode, ref, paid_at, received_by, receipt_no, token, wa_status, note, proof_id, reversed_at, reversed_by, reverse_reason FROM payments WHERE job_id=${jobId} ORDER BY id ASC`;
}

// Reversed payments stay in the table but are left out of every total.
async function resync(q, job, jobId, mutateHistory) {
  const agg = await q`SELECT COALESCE(SUM(amount),0) AS paid,
      string_agg(DISTINCT NULLIF(mode,''), ' + ') AS modes,
      string_agg(NULLIF(ref,''), ', ' ORDER BY id) AS refs
    FROM payments WHERE job_id=${jobId} AND reversed_at IS NULL`;
  const paid = Number(agg[0].paid) || 0;
  const balance = balanceOf(job, paid);
  const status = paymentStatusFor(job, paid);
  const history = parseHistory(job.history);
  mutateHistory(history, { paid, balance });
  if (status !== job.payment_status) history.push(entry("system", `Payment done: ${job.payment_status || "No"} → ${status}`));
  await q`UPDATE jobs SET advance_paid=${paid}, payment_mode=${agg[0].modes || ""}, payment_ref=${agg[0].refs || ""},
    payment_status=${status}, history=${JSON.stringify(history)}, updated_at=now() WHERE job_id=${jobId}`;
  return { paid, balance, status, history };
}

export async function recordPayment(q, jobId, { amount, mode, ref, note, user, proofId }) {
  const jr = await q`SELECT * FROM jobs WHERE job_id=${jobId}`;
  if (!jr.length) throw new Error("Job not found");
  const job = jr[0];
  const token = randomBytes(12).toString("hex");
  const ins = await q`INSERT INTO payments (job_id, amount, mode, ref, received_by, token)
    VALUES (${jobId}, ${amount}, ${mode}, ${ref || ""}, ${user || ""}, ${token}) RETURNING id`;
  const id = ins[0].id;
  const receipt = "RCP-" + String(id).padStart(6, "0");
  await q`UPDATE payments SET receipt_no=${receipt}, proof_id=${proofId || ""}, note=${note || ""} WHERE id=${id}`;

  let wa = { skipped: true };
  const out = await resync(
    q, job, jobId,
    (h, { balance }) => {
      h.push(entry(user, `Payment received ${inr(amount)} by ${mode}${ref ? ` (#${ref})` : ""} · ${receipt} · balance ${inr(balance)}${note ? ` · Remarks: ${note}` : ""}${proofId ? " · screenshot saved" : ""}`));
    },
  );

  if (waConfigured()) {
    wa = await sendPaymentReceiptWhatsApp({
      mobile: job.mobile, customerName: job.customer_name, amount, mode, jobId, balance: out.balance, token,
    });
    out.history.push(entry("system", wa.ok
      ? `Receipt ${receipt} sent on WhatsApp to +91 ${String(job.mobile).trim()}`
      : `WhatsApp receipt failed: ${wa.detail || "unknown"} — use "Send receipt" manually`));
    await q`UPDATE payments SET wa_status=${wa.ok ? "sent" : "failed"} WHERE id=${id}`;
  }
  await q`UPDATE jobs SET history=${JSON.stringify(out.history)}, payment_status=${out.status} WHERE job_id=${jobId}`;
  return { id, receipt, token, wa, ...out };
}

// Wrong entry: reverse it. The payment, its receipt number and screenshot stay on
// record with who / when / why, but the amount no longer counts.
export async function reversePayment(q, jobId, paymentId, { user, reason }) {
  const jr = await q`SELECT * FROM jobs WHERE job_id=${jobId}`;
  if (!jr.length) throw new Error("Job not found");
  const done = await q`UPDATE payments SET reversed_at=now(), reversed_by=${user || ""}, reverse_reason=${reason}
    WHERE id=${paymentId} AND job_id=${jobId} AND reversed_at IS NULL RETURNING amount, mode, ref, receipt_no`;
  if (!done.length) throw new Error("Payment not found or already reversed");
  const p = done[0];
  return resync(q, jr[0], jobId, (h, { balance }) => {
    h.push(entry(user, `Payment reversed ${inr(p.amount)} by ${p.mode || "—"}${p.ref ? ` (#${p.ref})` : ""} · ${p.receipt_no} — ${reason} · balance ${inr(balance)}`));
  });
}

// Saves total / discount / bill type as soon as they are changed on the job card, so the
// receipt, the bill and the balance check always use what staff see on screen.
export async function saveBill(q, jobId, b, user) {
  const jr = await q`SELECT * FROM jobs WHERE job_id=${jobId}`;
  if (!jr.length) throw new Error("Job not found");
  const plan = planBillChange(jr[0], b);
  if (plan.error) return { error: plan.error };
  const history = parseHistory(jr[0].history);
  if (!plan.changes.length) return { ...plan, history };
  for (const c of plan.changes) history.push(entry(user, c));
  if (plan.status !== jr[0].payment_status) history.push(entry("system", `Payment done: ${jr[0].payment_status || "No"} → ${plan.status}`));
  await q`UPDATE jobs SET total_amount=${plan.total_amount}, discount=${plan.discount}, bill_type=${plan.bill_type},
    payment_status=${plan.status}, history=${JSON.stringify(history)}, updated_at=now() WHERE job_id=${jobId}`;
  return { ...plan, history };
}
