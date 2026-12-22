// Server-side payment ledger: record / remove a payment and keep the job's totals,
// payment status, activity log and the WhatsApp receipt in step.
import { randomBytes } from "crypto";
import { entry, parseHistory } from "./history";
import { balanceOf, billTotals, inr, toNum, parseMoney } from "./payment";
import { sendPaymentReceiptWhatsApp, waConfigured } from "./whatsapp";

export async function listPayments(q, jobId) {
  return q`SELECT id, amount, mode, ref, paid_at, received_by, receipt_no, token, wa_status FROM payments WHERE job_id=${jobId} ORDER BY id ASC`;
}

async function resync(q, job, jobId, mutateHistory, newStatusFn) {
  const agg = await q`SELECT COALESCE(SUM(amount),0) AS paid,
      string_agg(DISTINCT NULLIF(mode,''), ' + ') AS modes,
      string_agg(NULLIF(ref,''), ', ' ORDER BY id) AS refs
    FROM payments WHERE job_id=${jobId}`;
  const paid = Number(agg[0].paid) || 0;
  const balance = balanceOf(job.total_amount, job.bill_type, paid);
  const totalSet = parseMoney(job.total_amount) !== null && toNum(job.total_amount) > 0;
  const status = newStatusFn({ paid, balance, totalSet });
  const history = parseHistory(job.history);
  mutateHistory(history, { paid, balance });
  await q`UPDATE jobs SET advance_paid=${paid}, payment_mode=${agg[0].modes || ""}, payment_ref=${agg[0].refs || ""},
    payment_status=${status}, history=${JSON.stringify(history)}, updated_at=now() WHERE job_id=${jobId}`;
  return { paid, balance, status, history };
}

export async function recordPayment(q, jobId, { amount, mode, ref, user }) {
  const jr = await q`SELECT * FROM jobs WHERE job_id=${jobId}`;
  if (!jr.length) throw new Error("Job not found");
  const job = jr[0];
  const token = randomBytes(12).toString("hex");
  const ins = await q`INSERT INTO payments (job_id, amount, mode, ref, received_by, token)
    VALUES (${jobId}, ${amount}, ${mode}, ${ref || ""}, ${user || ""}, ${token}) RETURNING id`;
  const id = ins[0].id;
  const receipt = "RCP-" + String(id).padStart(6, "0");
  await q`UPDATE payments SET receipt_no=${receipt} WHERE id=${id}`;

  let wa = { skipped: true };
  const out = await resync(
    q, job, jobId,
    (h, { balance }) => {
      h.push(entry(user, `Payment received ${inr(amount)} by ${mode}${ref ? ` (#${ref})` : ""} · ${receipt} · balance ${inr(balance)}`));
    },
    ({ balance, totalSet }) => (totalSet && balance <= 0.001 ? "Yes" : job.payment_status),
  );
  if (out.status === "Yes" && job.payment_status !== "Yes") {
    out.history.push(entry("system", "Payment complete — marked as paid"));
  }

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

export async function removePayment(q, jobId, paymentId, user) {
  const jr = await q`SELECT * FROM jobs WHERE job_id=${jobId}`;
  if (!jr.length) throw new Error("Job not found");
  const job = jr[0];
  const pr = await q`SELECT amount, mode, ref, receipt_no FROM payments WHERE id=${paymentId} AND job_id=${jobId}`;
  if (!pr.length) throw new Error("Payment not found");
  const p = pr[0];
  await q`DELETE FROM payments WHERE id=${paymentId} AND job_id=${jobId}`;
  return resync(
    q, job, jobId,
    (h) => { h.push(entry(user, `Payment removed ${inr(p.amount)} by ${p.mode || "—"}${p.ref ? ` (#${p.ref})` : ""} · ${p.receipt_no}`)); },
    ({ balance, totalSet }) => (job.payment_status === "Yes" && totalSet && balance > 0.001 ? "No" : job.payment_status),
  );
}
