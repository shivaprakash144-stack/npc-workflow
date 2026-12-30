import { billTotals, billTitle, inr, balanceOf, activePayments, sumPaid } from "@/lib/payment";
import { formatDay, formatStamp } from "@/lib/status";

const box = { border: "1px solid #d9d6cc", borderRadius: 10, padding: 16, background: "#fff", color: "#17171c", maxWidth: 760, margin: "0 auto", fontSize: 14, lineHeight: 1.55 };
const row = { display: "flex", justifyContent: "space-between", gap: 12 };
const th = { textAlign: "left", padding: "6px 8px", borderBottom: "2px solid #17171c", fontSize: 12.5, textTransform: "uppercase" };
const td = { padding: "6px 8px", borderBottom: "1px solid #e6e3da", verticalAlign: "top" };

const pad = (n) => String(n).padStart(2, "0");
// The public receipt gets real Date objects from the database, the bill page gets text.
const dateOnly = (v) => v instanceof Date ? `${pad(v.getDate())}-${pad(v.getMonth() + 1)}-${v.getFullYear()}` : (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "");

// kind="bill"    → Tax Invoice (GST) / Quotation (Non-GST) with all payments
// kind="receipt" → Consolidated receipt: the order, this payment, and every valid payment to date.
// Reversed payments never count; opening a reversed receipt says so and shows the valid ones.
export default function BillDocument({ kind = "bill", job, payments: allPayments = [], business = {}, payment, customerGstin }) {
  const isGst = job.bill_type === "GST";
  const t = billTotals(job);
  const isReceipt = kind === "receipt";
  const reversed = isReceipt && !!payment.reversed_at;
  const payments = activePayments(allPayments);
  const paid = sumPaid(payments);
  const balance = balanceOf(job, paid);
  const title = isReceipt ? (payments.length > 1 && !reversed ? "Consolidated Payment Receipt" : "Payment Receipt") : billTitle(job.bill_type);
  const docNo = (isGst ? "INV-" : "QTN-") + job.job_id;
  const item = [job.product_category, job.product_type].filter(Boolean).join(" – ") + (job.size_material ? ` (${job.size_material})` : "");

  return (
    <div className="bill-doc" style={box}>
      <div style={{ ...row, borderBottom: "2px solid #17171c", paddingBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{business.name || "NPC – New Print Creations"}</div>
          {business.address && <div style={{ whiteSpace: "pre-line" }}>{business.address}</div>}
          {business.phone && <div>Ph: {business.phone}</div>}
          {isGst && business.gstin && <div>GSTIN: <b>{business.gstin}</b></div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 800, fontSize: 20, textTransform: "uppercase" }}>{title}</div>
          {isReceipt
            ? <>
                <div>Receipt no: <b>{payment.receipt_no}</b></div>
                <div>Date: {formatStamp(payment.paid_at)}</div>
              </>
            : <>
                <div>{isGst ? "Invoice" : "Quotation"} no: <b>{docNo}</b></div>
                <div>Date: {dateOnly(job.order_date || job.created_at)}</div>
              </>}
        </div>
      </div>

      <div style={{ ...row, marginTop: 12 }}>
        <div>
          <div className="muted" style={{ fontSize: 12 }}>{isReceipt ? "Received from" : "Bill to"}</div>
          <div style={{ fontWeight: 700 }}>{job.customer_name}</div>
          <div>{job.mobile ? `+91 ${job.mobile}` : ""}</div>
          {customerGstin ? <div>GSTIN: {customerGstin}</div> : null}
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="muted" style={{ fontSize: 12 }}>Order</div>
          <div style={{ fontWeight: 700 }}>{job.job_id}</div>
          {job.delivery_date && <div>Delivery: {dateOnly(job.delivery_date)}</div>}
        </div>
      </div>

      {reversed && (
        <div style={{ marginTop: 16, border: "2px solid #c0392b", borderRadius: 8, padding: 12, color: "#c0392b", fontWeight: 700 }}>
          REVERSED — this receipt is cancelled and no longer valid.{payments.length > 0 ? " The payments that count are listed below." : ""}
        </div>
      )}
      {/* What the order is for comes first, on bills and receipts alike */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16 }}>
        <thead><tr><th style={th}>Description</th><th style={{ ...th, textAlign: "right" }}>Qty</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
        <tbody>
          <tr>
            <td style={td}>{item || "Printing job"}</td>
            <td style={{ ...td, textAlign: "right" }}>{job.quantity}</td>
            <td style={{ ...td, textAlign: "right" }}>{t.list > 0 ? inr(t.list) : "—"}</td>
          </tr>
        </tbody>
      </table>
      {isReceipt && (
        <div style={{ marginTop: 16, border: "1px solid #d9d6cc", borderRadius: 8, padding: 12, textDecoration: reversed ? "line-through" : "none" }}>
          <div style={row}><span>Amount received</span><b style={{ fontSize: 20 }}>{inr(payment.amount)}</b></div>
          <div style={row}><span>Mode of payment</span><b>{payment.mode}</b></div>
          {payment.ref ? <div style={row}><span>{payment.mode === "Cheque" ? "Cheque number" : "Transaction number"}</span><b>{payment.ref}</b></div> : null}
        </div>
      )}
      <div style={{ maxWidth: 340, marginLeft: "auto", marginTop: 10 }}>
        {t.discount > 0 && <>
          <div style={row}><span>Amount</span><span>{inr(t.list)}</span></div>
          <div style={row}><span>Discount</span><span>− {inr(t.discount)}</span></div>
        </>}
        <div style={row}><span>{isGst ? "Taxable value" : t.discount > 0 ? "Total after discount" : "Total"}</span><b>{t.list > 0 ? inr(t.sub) : "—"}</b></div>
        {isGst && <>
          <div style={row}><span>CGST 9%</span><span>{inr(t.cgst)}</span></div>
          <div style={row}><span>SGST 9%</span><span>{inr(t.sgst)}</span></div>
          <div style={{ ...row, borderTop: "1px solid #17171c", marginTop: 4, paddingTop: 4 }}><b>Grand total</b><b>{inr(t.grand)}</b></div>
        </>}
        {payments.map((p, i) => (
          <div key={p.id} style={row}><span>Payment {i + 1} · {formatDay(p.paid_at)} · {p.mode || "—"}</span><span>{inr(p.amount)}</span></div>
        ))}
        <div style={{ ...row, borderTop: payments.length ? "1px solid #e6e3da" : 0 }}><span>Total received</span><b>{inr(paid)}</b></div>
        <div style={{ ...row, fontWeight: 800 }}><span>Balance due</span><span>{t.list > 0 ? inr(balance) : "—"}</span></div>
      </div>

      {payments.length > 0 && (
        <>
          <div style={{ fontWeight: 700, marginTop: 16 }}>Payments received</div>
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", marginTop: 4 }}>
            <thead><tr><th style={th}>No.</th><th style={th}>Date</th><th style={{ ...th, textAlign: "right" }}>Amount</th><th style={th}>Mode</th><th style={th}>Txn / Cheque no.</th><th style={th}>Receipt</th></tr></thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={p.id} style={isReceipt && p.id === payment.id ? { fontWeight: 700 } : undefined}>
                  <td style={td}>{i + 1}</td><td style={{ ...td, whiteSpace: "nowrap" }}>{formatDay(p.paid_at)}</td><td style={{ ...td, textAlign: "right" }}>{inr(p.amount)}</td><td style={td}>{p.mode}</td>
                  <td style={td}>{p.ref || "—"}</td><td style={{ ...td, whiteSpace: "nowrap" }}>{p.receipt_no}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      <div className="muted" style={{ fontSize: 12, marginTop: 18, borderTop: "1px solid #e6e3da", paddingTop: 8 }}>
        {isReceipt
          ? "This is a computer-generated receipt and does not need a signature."
          : isGst ? "This is a computer-generated tax invoice." : "This is a quotation, not a tax invoice. Prices are for the items listed above."}
      </div>
    </div>
  );
}
