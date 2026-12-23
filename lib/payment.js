// Payments on a job card: GST / Non-GST bill, several payments (each with its own
// mode and transaction / cheque number), balance and helpers. Shared by API + UI.
export const PAYMENT_MODES = ["", "Cash", "Cheque", "Online", "Card"];
export const PAY_MODES = PAYMENT_MODES.filter(Boolean);
export const REF_REQUIRED_MODES = ["Cheque", "Online"];
export const BILL_TYPES = ["Non-GST", "GST"];
export const GST_RATE = 0.18;

// Stored value stays "Non-GST"; everywhere on screen, in Excel and in the sheet it reads "Quotation".
export const billTypeLabel = (billType) => (billType === "GST" ? "GST" : "Quotation");

export const billTitle = (billType) => (billType === "GST" ? "Tax Invoice" : "Quotation");

export function refLabel(mode) {
  if (mode === "Cheque") return "Cheque number *";
  if (mode === "Online") return "Transaction number *";
  return "Card slip / reference (optional)";
}

// "1,250.50" -> 1250.5 ; "" / null -> null ; invalid -> NaN
export function parseMoney(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[,₹\s]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Number(s);
}

export const toNum = (v) => { const n = parseMoney(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// GST bills: 18% is ADDED on top of the entered amount (9% CGST + 9% SGST).
export function billTotals(total, billType) {
  const sub = toNum(total);
  const gst = billType === "GST" ? r2(sub * GST_RATE) : 0;
  const cgst = r2(gst / 2);
  const sgst = r2(gst - cgst);
  return { sub, gst, cgst, sgst, grand: r2(sub + gst) };
}
export const balanceOf = (total, billType, paid) => Math.max(0, r2(billTotals(total, billType).grand - toNum(paid)));

// Payment done is never picked by hand: Yes / Partially Paid / No follows the money received.
export const PARTIAL = "Partially Paid";
export function paymentStatusFor(total, billType, paid) {
  const got = toNum(paid);
  const grand = billTotals(total, billType).grand;
  if (grand > 0 && got + 0.001 >= grand) return "Yes";
  return got > 0 ? PARTIAL : "No";
}
export const isPaid = (status) => String(status || "").toLowerCase() === "yes";
export const paymentLabel = (status) => (isPaid(status) ? "Paid" : status === PARTIAL ? PARTIAL : "Payment pending");
export const statusPill = (status) => (isPaid(status) ? "pill-cyan" : status === PARTIAL ? "pill-yellow" : "pill-red");

// A reversed payment stays on record but no longer counts.
export const activePayments = (payments) => (payments || []).filter((p) => !p.reversed_at);
export const sumPaid = (payments) => r2(activePayments(payments).reduce((s, p) => s + Number(p.amount || 0), 0));
// Everything a consolidated receipt covers: this payment plus the ones before it.
export const paymentsUpTo = (payments, id) => activePayments(payments).filter((p) => Number(p.id) <= Number(id));

// Validate the optional first payment entered while creating a job card.
export function checkPayment(b) {
  const total = parseMoney(b.total_amount);
  const advance = parseMoney(b.advance_paid);
  if (Number.isNaN(total)) return { error: "Total amount must be a number (up to 2 decimals)" };
  if (Number.isNaN(advance)) return { error: "Advance paid must be a number (up to 2 decimals)" };
  const billType = b.bill_type === "GST" ? "GST" : "Non-GST";
  const grand = billTotals(total, billType).grand;
  if (total !== null && advance !== null && advance > grand) {
    return { error: "Advance paid cannot be more than the bill total" };
  }
  const mode = PAY_MODES.includes(b.payment_mode) ? b.payment_mode : "";
  const ref = String(b.payment_ref || "").trim();
  if (ref.length > 60) return { error: "Transaction / cheque number must be under 60 characters" };
  if ((advance || 0) > 0 && !mode) return { error: "Select the mode of payment" };
  if ((advance || 0) > 0 && REF_REQUIRED_MODES.includes(mode) && !ref) {
    return { error: mode === "Cheque" ? "Cheque number is required for cheque payments" : "Transaction number is required for online payments" };
  }
  return { total, advance, mode, ref: mode === "Cash" ? "" : ref, billType };
}

// Validate one payment being added to an existing job.
export function checkNewPayment(b, job, paidSoFar) {
  const amount = parseMoney(b.amount);
  if (amount === null || Number.isNaN(amount) || amount <= 0) return { error: "Enter the amount received" };
  const mode = PAY_MODES.includes(b.mode) ? b.mode : "";
  if (!mode) return { error: "Select the mode of payment" };
  const ref = String(b.ref || "").trim();
  if (ref.length > 60) return { error: "Transaction / cheque number must be under 60 characters" };
  if (REF_REQUIRED_MODES.includes(mode) && !ref) {
    return { error: mode === "Cheque" ? "Cheque number is required for cheque payments" : "Transaction number is required for online payments" };
  }
  const totalSet = parseMoney(job.total_amount) !== null && toNum(job.total_amount) > 0;
  if (totalSet) {
    const bal = balanceOf(job.total_amount, job.bill_type, paidSoFar);
    if (amount > bal + 0.001) return { error: `Amount is more than the balance (${inr(bal)})` };
  }
  return { amount, mode, ref: mode === "Cash" ? "" : ref };
}
