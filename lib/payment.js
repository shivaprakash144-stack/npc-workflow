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

// Remarks belong to cash payments, which have no transaction or cheque number.
const cashNote = (mode, note) => (mode === "Cash" ? String(note || "").trim().slice(0, 200) : "");

// The one bill calculation. Takes the job ({ total_amount, discount, bill_type }).
// Discount comes off first; GST bills then ADD 18% (9% CGST + 9% SGST) on what is left.
export function billTotals(job) {
  const list = toNum(job.total_amount);
  const discount = Math.min(toNum(job.discount), list);
  const sub = r2(list - discount);
  const gst = job.bill_type === "GST" ? r2(sub * GST_RATE) : 0;
  const cgst = r2(gst / 2);
  const sgst = r2(gst - cgst);
  return { list, discount, sub, gst, cgst, sgst, grand: r2(sub + gst) };
}
export const balanceOf = (job, paid) => Math.max(0, r2(billTotals(job).grand - toNum(paid)));

export function checkDiscount(total, discount) {
  if (Number.isNaN(discount)) return "Discount must be a number (up to 2 decimals)";
  if ((discount || 0) > (total || 0)) return total ? "Discount cannot be more than the total amount" : "Enter the total amount before giving a discount";
  return "";
}

// Payment done is never picked by hand: Yes / Partially Paid / No follows the money received.
export const PARTIAL = "Partially Paid";
export function paymentStatusFor(job, paid) {
  const got = toNum(paid);
  const { list, grand } = billTotals(job);
  if (list > 0 && got + 0.001 >= grand) return "Yes";
  return got > 0 ? PARTIAL : "No";
}
export const isPaid = (status) => String(status || "").toLowerCase() === "yes";
export const paymentLabel = (status) => (isPaid(status) ? "Paid" : status === PARTIAL ? PARTIAL : "Payment pending");
export const statusPill = (status) => (isPaid(status) ? "pill-cyan" : status === PARTIAL ? "pill-yellow" : "pill-red");

// A reversed payment stays on record but no longer counts.
export const activePayments = (payments) => (payments || []).filter((p) => !p.reversed_at);
export const sumPaid = (payments) => r2(activePayments(payments).reduce((s, p) => s + Number(p.amount || 0), 0));

// Checks a change to total / discount / bill type against the saved job and works out the
// new Payment done. Fields that are not sent keep their saved value.
export function planBillChange(oldJ, b) {
  const oldTotal = parseMoney(oldJ.total_amount);
  const oldDiscount = toNum(oldJ.discount);
  const oldType = oldJ.bill_type === "GST" ? "GST" : "Non-GST";
  const total = b.total_amount === undefined ? oldTotal : parseMoney(b.total_amount);
  if (Number.isNaN(total)) return { error: "Total amount must be a number (up to 2 decimals)" };
  const type = b.bill_type === undefined ? oldType : (b.bill_type === "GST" ? "GST" : "Non-GST");
  const discount = b.discount === undefined ? oldDiscount : (parseMoney(b.discount) ?? 0);
  const badDiscount = checkDiscount(total, discount);
  if (badDiscount) return { error: badDiscount };
  const bill = { total_amount: total, discount, bill_type: type };
  const { grand } = billTotals(bill);
  if (total !== null && grand + 0.001 < toNum(oldJ.advance_paid)) {
    return { error: `Bill total (${inr(grand)}) cannot be less than the ${inr(oldJ.advance_paid)} already received` };
  }
  const changes = [];
  if (total !== oldTotal) changes.push(`Total amount: ${oldTotal === null ? "—" : inr(oldTotal)} → ${total === null ? "—" : inr(total)}`);
  if (discount !== oldDiscount) changes.push(`Discount: ${inr(oldDiscount)} → ${inr(discount)}`);
  if (type !== oldType) changes.push(`Bill type: ${billTypeLabel(oldType)} → ${billTypeLabel(type)}`);
  // Older jobs marked paid by hand (no payments recorded) are left as they are.
  const paidByHand = oldJ.payment_status === "Yes" && toNum(oldJ.advance_paid) === 0 && paymentStatusFor(oldJ, 0) !== "Yes";
  const status = changes.length && !paidByHand ? paymentStatusFor(bill, oldJ.advance_paid) : (oldJ.payment_status || "No");
  return { ...bill, status, changes };
}

// Validate the optional first payment entered while creating a job card.
export function checkPayment(b) {
  const total = parseMoney(b.total_amount);
  const advance = parseMoney(b.advance_paid);
  if (Number.isNaN(total)) return { error: "Total amount must be a number (up to 2 decimals)" };
  if (Number.isNaN(advance)) return { error: "Advance paid must be a number (up to 2 decimals)" };
  const billType = b.bill_type === "GST" ? "GST" : "Non-GST";
  const discount = parseMoney(b.discount);
  const badDiscount = checkDiscount(total, discount);
  if (badDiscount) return { error: badDiscount };
  const grand = billTotals({ total_amount: total, discount, bill_type: billType }).grand;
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
  return { total, discount: discount || 0, advance, mode, ref: mode === "Cash" ? "" : ref, note: cashNote(mode, b.payment_note), billType };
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
    const bal = balanceOf(job, paidSoFar);
    if (amount > bal + 0.001) return { error: `Amount is more than the balance (${inr(bal)})` };
  }
  return { amount, mode, ref: mode === "Cash" ? "" : ref, note: cashNote(mode, b.note) };
}
