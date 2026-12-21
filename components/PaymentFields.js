"use client";

import { Field, Select, Text } from "@/components/Field";
import { PAYMENT } from "@/lib/options";
import { PAYMENT_MODES, REF_REQUIRED_MODES, refLabel, balanceOf, inr, toNum } from "@/lib/payment";

// Drop inside a <div className="form-grid">. `data` is the job / form object.
export default function PaymentFields({ data, set }) {
  const mode = data.payment_mode || "";
  const balance = balanceOf(data.total_amount, data.advance_paid);
  const showRef = !!mode && mode !== "Cash";
  const over = toNum(data.advance_paid) > toNum(data.total_amount) && toNum(data.total_amount) > 0;
  return (
    <>
      <Field label="Payment done"><Select value={data.payment_status || "No"} onChange={(v) => set("payment_status", v)} options={PAYMENT} /></Field>
      <Field label="Total amount (₹)"><Text value={data.total_amount ?? ""} onChange={(v) => set("total_amount", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" /></Field>
      <Field label="Advance paid (₹)"><Text value={data.advance_paid ?? ""} onChange={(v) => set("advance_paid", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" /></Field>
      <Field label="Balance (₹)">
        <div className="text-input" style={{ fontWeight: 700, background: "var(--bg-soft, #f4f3ee)" }}>{inr(balance)}</div>
      </Field>
      <Field label="Mode of payment" full={!showRef}><Select value={mode} onChange={(v) => set("payment_mode", v)} options={PAYMENT_MODES} /></Field>
      {showRef && (
        <Field label={refLabel(mode)}>
          <Text value={data.payment_ref ?? ""} onChange={(v) => set("payment_ref", v)} maxLength={60}
            placeholder={mode === "Cheque" ? "Cheque no." : mode === "Online" ? "UPI / bank transaction no." : "Slip no."} />
        </Field>
      )}
      {over && <div className="full alert alert-error">Advance is more than the total amount</div>}
    </>
  );
}
