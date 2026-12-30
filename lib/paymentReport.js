// Payment columns and the payment-by-payment sheet used by the job Excel reports.
import { activePayments, balanceOf, billTotals, billTypeLabel, inr, sumPaid } from "./payment";
import { formatDay, formatStamp } from "./status";

export async function fetchPaymentsByJob() {
  const res = await fetch("/api/payments", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load the payments for the report");
  const map = new Map();
  for (const p of data.payments) map.set(p.job_id, [...(map.get(p.job_id) || []), p]);
  return map;
}

const hasTotal = (j) => j.total_amount != null && j.total_amount !== "";

export function billColumns(j, list = []) {
  const valid = activePayments(list);
  const t = billTotals(j);
  return {
    "Bill Type": billTypeLabel(j.bill_type),
    "Amount (before GST)": hasTotal(j) ? t.list : "",
    "Discount": t.discount || "",
    "GST 18%": hasTotal(j) ? t.gst : "",
    "Bill Total": hasTotal(j) ? t.grand : "",
    "Received": valid.length ? sumPaid(valid) : Number(j.advance_paid) || "",
    "Balance": hasTotal(j) ? balanceOf(j, j.advance_paid) : "",
    "No. of Payments": valid.length || "",
    "All Payments Received": valid.map((p, i) => `${i + 1}) ${formatDay(p.paid_at)} ${inr(p.amount)} ${p.mode}${p.ref ? ` #${p.ref}` : ""}`).join("; "),
    "Payment Mode(s)": j.payment_mode || "",
    "Transaction / Cheque No(s)": j.payment_ref || "",
  };
}

// One row per payment, earlier ones included. Reversed entries are shown but never counted.
export function paymentRows(jobs, byJob) {
  const rows = [];
  for (const j of jobs) {
    let got = 0, n = 0;
    for (const p of byJob.get(j.job_id) || []) {
      const amount = Number(p.amount);
      const reversed = !!p.reversed_at;
      if (!reversed) { got = Math.round((got + amount) * 100) / 100; n += 1; }
      rows.push({
        "Job ID": j.job_id, "Customer": j.customer_name, "Mobile": j.mobile,
        "Order Date": String(j.order_date || "").slice(0, 10),
        "Payment No": reversed ? "" : n,
        "Payment Date": formatDay(p.paid_at), "Receipt No": p.receipt_no,
        "Status": reversed ? "Reversed" : "Received",
        "Amount Received": reversed ? 0 : amount,
        "Reversed Amount": reversed ? amount : "",
        "Mode": p.mode || "", "Transaction / Cheque No": p.ref || "",
        "Remarks": p.note || "", "Received By": p.received_by || "",
        "Bill Type": billTypeLabel(j.bill_type), "Bill Total": hasTotal(j) ? billTotals(j).grand : "",
        "Total Received So Far": got, "Balance After": hasTotal(j) ? balanceOf(j, got) : "",
        "Reversed On": reversed ? formatStamp(p.reversed_at) : "", "Reversed By": p.reversed_by || "", "Reverse Reason": p.reverse_reason || "",
      });
    }
  }
  return rows;
}
