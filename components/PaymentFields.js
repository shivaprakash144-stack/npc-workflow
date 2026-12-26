"use client";

import { Field, Select, Text } from "@/components/Field";
import ProofUpload from "@/components/ProofUpload";
import { PAYMENT_MODES, BILL_TYPES, refLabel, billTotals, balanceOf, inr, toNum, billTypeLabel, paymentStatusFor, statusPill } from "@/lib/payment";

// Used on the New job card form: bill type, total and an optional first payment (advance).
// Further payments are added from the job card. Drop inside <div className="form-grid">.
export default function PaymentFields({ data, set }) {
  const mode = data.payment_mode || "";
  const t = billTotals(data);
  const showRef = !!mode && mode !== "Cash";
  const over = toNum(data.advance_paid) > t.grand && t.list > 0;
  const status = paymentStatusFor(data, data.advance_paid);
  return (
    <>
      <Field label="Bill type"><Select value={data.bill_type || "Non-GST"} onChange={(v) => set("bill_type", v)} options={BILL_TYPES} labelOf={billTypeLabel} /></Field>
      <Field label={data.bill_type === "GST" ? "Amount before GST (₹)" : "Total amount (₹)"}><Text value={data.total_amount ?? ""} onChange={(v) => set("total_amount", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" /></Field>
      <Field label="Discount (₹, optional)"><Text value={data.discount ?? ""} onChange={(v) => set("discount", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" /></Field>
      <Field label="Bill total (₹)"><div className="text-input" style={{ fontWeight: 700 }}>{inr(t.grand)}</div></Field>
      {data.bill_type === "GST" && (
        <div className="full muted" style={{ fontSize: 13 }}>
          {t.discount > 0 ? `After discount: ${inr(t.sub)} · ` : ""}GST 18%: {inr(t.gst)}
        </div>
      )}
      {toNum(data.discount) > t.list && <div className="full alert alert-error">Discount is more than the total amount</div>}
      <Field label="Advance paid (₹)"><Text value={data.advance_paid ?? ""} onChange={(v) => set("advance_paid", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" /></Field>
      <Field label="Balance (₹)">
        <div className="text-input" style={{ fontWeight: 700 }}>{inr(balanceOf(data, data.advance_paid))}</div>
      </Field>
      <div className="full">
        <ProofUpload mode={mode} value={data.payment_ref || ""} onFile={(f) => set("proof_file", f)}
          onRef={(v) => { set("payment_ref", v); if (!mode || mode === "Cash") set("payment_mode", "Online"); }} />
      </div>
      <Field label="Mode of payment" full={!showRef}><Select value={mode} onChange={(v) => set("payment_mode", v)} options={PAYMENT_MODES} /></Field>
      {showRef && (
        <Field label={refLabel(mode)}>
          <Text value={data.payment_ref ?? ""} onChange={(v) => set("payment_ref", v)} maxLength={60}
            placeholder={mode === "Cheque" ? "Cheque no." : mode === "Online" ? "UPI / bank transaction no." : "Slip no."} />
        </Field>
      )}
      {mode === "Cash" && (
        <Field label="Cash remarks (optional)" full>
          <textarea rows={2} maxLength={200} value={data.payment_note ?? ""} onChange={(e) => set("payment_note", e.target.value)} placeholder="e.g. Received by Ravi at the counter" />
        </Field>
      )}
      <Field label="Payment done (automatic)" full><span className={`pill ${statusPill(status)}`}>{status}</span></Field>
      {over && <div className="full alert alert-error">Advance is more than the bill total</div>}
    </>
  );
}
