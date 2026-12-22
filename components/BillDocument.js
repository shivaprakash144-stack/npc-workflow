import { billTotals, billTitle, inr, balanceOf } from "@/lib/payment";
import { formatStamp } from "@/lib/status";

const box = { border: "1px solid #d9d6cc", borderRadius: 10, padding: 16, background: "#fff", color: "#17171c", maxWidth: 760, margin: "0 auto", fontSize: 14, lineHeight: 1.55 };
const row = { display: "flex", justifyContent: "space-between", gap: 12 };
const th = { textAlign: "left", padding: "6px 8px", borderBottom: "2px solid #17171c", fontSize: 12.5, textTransform: "uppercase" };
const td = { padding: "6px 8px", borderBottom: "1px solid #e6e3da", verticalAlign: "top" };

const dateOnly = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "");

// kind="bill"    → Tax Invoice (GST) / Quotation (Non-GST) with all payments
// kind="receipt" → Payment receipt for one payment
export default function BillDocument({ kind = "bill", job, payments = [], business = {}, payment, customerGstin }) {
  const isGst = job.bill_type === "GST";
  const t = billTotals(job.total_amount, job.bill_type);
  const paid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const balance = balanceOf(job.total_amount, job.bill_type, paid);
  const title = kind === "receipt" ? "Payment Receipt" : billTitle(job.bill_type);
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
          {kind === "receipt"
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
          <div className="muted" style={{ fontSize: 12 }}>{kind === "receipt" ? "Received from" : "Bill to"}</div>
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

      {kind === "receipt" ? (
        <div style={{ marginTop: 16, border: "1px solid #d9d6cc", borderRadius: 8, padding: 12 }}>
          <div style={row}><span>Amount received</span><b style={{ fontSize: 20 }}>{inr(payment.amount)}</b></div>
          <div style={row}><span>Mode of payment</span><b>{payment.mode}</b></div>
          {payment.ref ? <div style={row}><span>{payment.mode === "Cheque" ? "Cheque number" : "Transaction number"}</span><b>{payment.ref}</b></div> : null}
          <div style={row}><span>Towards</span><b>{item || job.job_id} · {isGst ? "Invoice" : "Quotation"} {docNo}</b></div>
          <hr style={{ border: 0, borderTop: "1px solid #e6e3da", margin: "10px 0" }} />
          <div style={row}><span>{isGst ? "Bill total (incl. GST)" : "Total"}</span><b>{inr(t.grand)}</b></div>
          <div style={row}><span>Total received to date</span><b>{inr(paid)}</b></div>
          <div style={row}><span>Balance due</span><b>{inr(balance)}</b></div>
        </div>
      ) : (
        <>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16 }}>
            <thead><tr><th style={th}>Description</th><th style={{ ...th, textAlign: "right" }}>Qty</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
            <tbody>
              <tr>
                <td style={td}>{item || "Printing job"}</td>
                <td style={{ ...td, textAlign: "right" }}>{job.quantity}</td>
                <td style={{ ...td, textAlign: "right" }}>{inr(t.sub)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ maxWidth: 320, marginLeft: "auto", marginTop: 10 }}>
            <div style={row}><span>{isGst ? "Taxable value" : "Total"}</span><b>{inr(t.sub)}</b></div>
            {isGst && <>
              <div style={row}><span>CGST 9%</span><span>{inr(t.cgst)}</span></div>
              <div style={row}><span>SGST 9%</span><span>{inr(t.sgst)}</span></div>
              <div style={{ ...row, borderTop: "1px solid #17171c", marginTop: 4, paddingTop: 4 }}><b>Grand total</b><b>{inr(t.grand)}</b></div>
            </>}
            <div style={row}><span>Received</span><span>{inr(paid)}</span></div>
            <div style={{ ...row, fontWeight: 800 }}><span>Balance due</span><span>{inr(balance)}</span></div>
          </div>

          {payments.length > 0 && (
            <>
              <div style={{ fontWeight: 700, marginTop: 16 }}>Payments received</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 4 }}>
                <thead><tr><th style={th}>Date</th><th style={th}>Receipt</th><th style={th}>Mode</th><th style={th}>Txn / Cheque no.</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td style={td}>{formatStamp(p.paid_at)}</td><td style={td}>{p.receipt_no}</td><td style={td}>{p.mode}</td>
                      <td style={td}>{p.ref || "—"}</td><td style={{ ...td, textAlign: "right" }}>{inr(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}

      <div className="muted" style={{ fontSize: 12, marginTop: 18, borderTop: "1px solid #e6e3da", paddingTop: 8 }}>
        {kind === "receipt"
          ? "This is a computer-generated receipt and does not need a signature."
          : isGst ? "This is a computer-generated tax invoice." : "This is a quotation, not a tax invoice. Prices are for the items listed above."}
      </div>
    </div>
  );
}
