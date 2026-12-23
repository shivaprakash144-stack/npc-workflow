"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Field, Select, Text } from "@/components/Field";
import ProofUpload from "@/components/ProofUpload";
import { uploadProof } from "@/lib/readProof";
import { BILL_TYPES, PAY_MODES, REF_REQUIRED_MODES, billTotals, balanceOf, billTitle, inr, refLabel, toNum, billTypeLabel, statusPill, sumPaid, paymentsUpTo } from "@/lib/payment";
import { formatStamp } from "@/lib/status";

// Payment block of the job card: bill type + total, every payment received
// (each with its own mode and number), balance, receipts and the bill / quotation.
export default function PaymentSection({ job, jobId, set, role, onJobPatch }) {
  const [payments, setPayments] = useState([]);
  const [form, setForm] = useState({ amount: "", mode: "", ref: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState(null);
  const [proofKey, setProofKey] = useState(0); // remounts the uploader after a save
  const [reversing, setReversing] = useState(null); // { id, reason }
  const canReverse = ["owner", "manager"].includes(role);

  const load = useCallback(async () => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/payments`, { cache: "no-store" });
    if (res.ok) setPayments((await res.json()).payments || []);
  }, [jobId]);
  useEffect(() => { load(); }, [load]);

  const paid = sumPaid(payments);
  const t = billTotals(job);
  const balance = balanceOf(job, paid);
  const isGst = job.bill_type === "GST";
  const needsRef = REF_REQUIRED_MODES.includes(form.mode);

  async function send(method, body, failText) {
    setBusy(true); setError(""); setNote("");
    try {
      const payload = typeof body === "function" ? await body() : body;
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/payments`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || failText);
      setPayments(data.payments || []);
      onJobPatch({ payment_status: data.job.payment_status, advance_paid: data.job.advance_paid, history: JSON.stringify(data.job.history || []) });
      return data;
    } catch (e) {
      setError(e.message || failText);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const data = await send("POST", async () => ({ ...form, proof_id: file ? await uploadProof(file) : "" }), "Could not add the payment");
    if (!data) return;
    setForm({ amount: "", mode: "", ref: "" });
    setFile(null); setProofKey((k) => k + 1);
    setNote(data.whatsapp === "sent" ? `Payment added · receipt ${data.receipt} sent on WhatsApp`
      : data.whatsapp === "failed" ? `Payment added · WhatsApp failed — use “Send receipt” below`
      : `Payment added · ${data.receipt}`);
  }

  async function reverse() {
    const data = await send("PATCH", reversing, "Could not reverse the payment");
    if (!data) return;
    setReversing(null);
    setNote("Payment reversed. It stays on record but no longer counts.");
  }

  function waLink(p) {
    const url = `${window.location.origin}/r/${p.token}`;
    // Consolidated: this payment together with the ones before it.
    const upTo = paymentsUpTo(payments, p.id);
    const got = sumPaid(upTo);
    const soFar = upTo.length > 1 ? ` Total received so far: ${inr(got)} (${upTo.length} payments).` : "";
    const due = t.list > 0 ? ` Balance due: ${inr(balanceOf(job, got))}.` : "";
    const msg = `Hi ${job.customer_name}, we received your payment of ${inr(p.amount)} by ${p.mode} for order ${jobId}.${soFar}${due} Receipt: ${url} — NPC New Print Creations`;
    return `https://wa.me/91${job.mobile}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <section className="section-card">
      <div className="section-title"><span className="sec-dot" style={{ background: "var(--key)" }} />Payment</div>
      <div className="form-grid">
        <Field label="Bill type"><Select value={job.bill_type || "Non-GST"} onChange={(v) => set("bill_type", v)} options={BILL_TYPES} labelOf={billTypeLabel} /></Field>
        <Field label={isGst ? "Amount before GST (₹)" : "Total amount (₹)"}>
          <Text value={job.total_amount ?? ""} onChange={(v) => set("total_amount", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" />
        </Field>
        <Field label="Discount (₹, optional)">
          <Text value={job.discount ?? ""} onChange={(v) => set("discount", v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" />
        </Field>
        <Field label="Payment done (automatic)"><span className={`pill ${statusPill(job.payment_status)}`}>{job.payment_status || "No"}</span></Field>
      </div>

      <div style={{ marginTop: 12, fontSize: 14, lineHeight: 1.9 }}>
        {t.discount > 0 && <>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Amount</span><b>{inr(t.list)}</b></div>
          <div style={{ display: "flex", justifyContent: "space-between" }}><span>Discount</span><b>− {inr(t.discount)}</b></div>
        </>}
        {isGst && <div style={{ display: "flex", justifyContent: "space-between" }}><span>GST 18% (CGST 9% + SGST 9%)</span><b>{inr(t.gst)}</b></div>}
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>{isGst ? "Bill total (incl. GST)" : t.discount > 0 ? "Total after discount" : "Total"}</span><b>{inr(t.grand)}</b></div>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>Received so far</span><b>{inr(paid)}</b></div>
        <div style={{ display: "flex", justifyContent: "space-between", color: balance > 0 ? "var(--red)" : "inherit" }}><span>Balance</span><b>{inr(balance)}</b></div>
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>Save the job after changing bill type, total or discount.</p>

      <div className="eyebrow" style={{ marginTop: 16 }}>Payments received</div>
      {payments.length === 0 && <p className="muted" style={{ marginTop: 6 }}>No payments recorded yet.</p>}
      {payments.map((p) => (
        <div key={p.id} className={`list-row${p.reversed_at ? " pay-reversed" : ""}`} style={{ marginTop: 8 }}>
          <div className="row-top">
            <span className="row-title" style={{ marginTop: 0 }}>{inr(p.amount)} · {p.mode || "—"}</span>
            <span className={`pill ${p.reversed_at ? "pill-red" : "pill-gray"}`}>{p.receipt_no}{p.reversed_at ? " · Reversed" : ""}</span>
          </div>
          <div className="row-sub">
            {formatStamp(p.paid_at)}{p.received_by ? ` · ${p.received_by}` : ""}{p.ref ? ` · ${p.mode === "Cheque" ? "Cheque" : "Txn"} no. ${p.ref}` : ""}
            {p.wa_status === "sent" ? " · WhatsApp sent ✓" : p.wa_status === "failed" ? " · WhatsApp failed" : ""}
          </div>
          {p.reversed_at && (
            <div className="row-sub">Reversed {formatStamp(p.reversed_at)}{p.reversed_by ? ` by ${p.reversed_by}` : ""} · {p.reverse_reason}</div>
          )}
          <div className="btn-row" style={{ marginTop: 8 }}>
            {!p.reversed_at && /^\d{10}$/.test(String(job.mobile || "")) && (
              <a className="btn-ghost" style={{ textAlign: "center", background: "#e7f8ee", borderColor: "#1f9d55", color: "#146c3a", fontWeight: 700 }}
                href={waLink(p)} target="_blank" rel="noreferrer">Send receipt on WhatsApp</a>
            )}
            <a className="btn-ghost" style={{ textAlign: "center" }} href={`/r/${p.token}`} target="_blank" rel="noreferrer">View receipt</a>
            {p.proof_id && <a className="btn-ghost" style={{ textAlign: "center" }} href={`/api/payment-proofs/${p.proof_id}`} target="_blank" rel="noreferrer">View screenshot</a>}
            {canReverse && !p.reversed_at && reversing?.id !== p.id && (
              <button type="button" className="btn-ghost edit-only" onClick={() => setReversing({ id: p.id, reason: "" })} disabled={busy}>Reverse</button>
            )}
          </div>
          {reversing?.id === p.id && (
            <div style={{ marginTop: 10 }}>
              <Field label={`Reason for reversing ${p.receipt_no} *`}>
                <Text value={reversing.reason} onChange={(v) => setReversing((r) => ({ ...r, reason: v }))} maxLength={200} placeholder="e.g. Wrong amount entered" />
              </Field>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button type="button" className="btn-ghost" onClick={() => setReversing(null)} disabled={busy}>Cancel</button>
                <button type="button" className="btn-ghost" style={{ color: "var(--red)", borderColor: "var(--red)" }} onClick={reverse} disabled={busy || !reversing.reason.trim()}>
                  {busy ? "Reversing…" : `Reverse ${inr(p.amount)}`}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      <div className="eyebrow" style={{ marginTop: 16 }}>Add a payment</div>
      <div style={{ marginTop: 8, marginBottom: 12 }}>
        <ProofUpload key={proofKey} mode={form.mode} value={form.ref} onFile={setFile}
          onRef={(v) => setForm((f) => ({ ...f, ref: v, mode: !f.mode || f.mode === "Cash" ? "Online" : f.mode }))} />
      </div>
      <div className="form-grid" style={{ marginTop: 6 }}>
        <Field label="Amount received (₹)"><Text value={form.amount} onChange={(v) => setForm((f) => ({ ...f, amount: v.replace(/[^0-9.]/g, "") }))} inputMode="decimal" placeholder={balance > 0 ? String(balance) : "0"} /></Field>
        <Field label="Mode of payment"><Select value={form.mode} onChange={(v) => setForm((f) => ({ ...f, mode: v }))} options={["", ...PAY_MODES]} /></Field>
        {form.mode && form.mode !== "Cash" && (
          <Field label={refLabel(form.mode)} full>
            <Text value={form.ref} onChange={(v) => setForm((f) => ({ ...f, ref: v }))} maxLength={60}
              placeholder={form.mode === "Cheque" ? "Cheque no." : form.mode === "Online" ? "UPI / bank transaction no." : "Slip no."} />
          </Field>
        )}
      </div>
      {error && <div className="alert alert-error" style={{ marginTop: 10 }}>{error}</div>}
      {toNum(job.discount) > t.list && <div className="alert alert-error" style={{ marginTop: 10 }}>Discount is more than the total amount</div>}
      {note && <div className="alert" style={{ marginTop: 10 }}>{note}</div>}
      <button type="button" className="btn-secondary" style={{ marginTop: 10, width: "100%" }} onClick={add}
        disabled={busy || !toNum(form.amount) || !form.mode || (needsRef && !form.ref.trim())}>
        {busy ? "Saving…" : "+ Add payment & send receipt"}
      </button>

      <Link className="btn-ghost" style={{ display: "block", textAlign: "center", marginTop: 14 }} href={`/jobs/${encodeURIComponent(jobId)}/bill`}>
        View {billTitle(job.bill_type)} (print / save PDF)
      </Link>
    </section>
  );
}
