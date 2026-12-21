// Payment details on a job card: total, advance paid, balance (auto), mode, and
// the transaction / cheque number. Shared by the API routes and the UI.
export const PAYMENT_MODES = ["", "Cash", "Cheque", "Online", "Card"];
export const REF_REQUIRED_MODES = ["Cheque", "Online"];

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
export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const balanceOf = (total, advance) => Math.max(0, toNum(total) - toNum(advance));

// Merge incoming fields with the stored job (fields not sent keep their old value)
// and validate. Returns { error } or { total, advance, mode, ref }.
export function checkPayment(b, old = {}) {
  const pick = (k) => (b[k] === undefined ? old[k] : b[k]);
  const total = parseMoney(pick("total_amount"));
  const advance = parseMoney(pick("advance_paid"));
  if (Number.isNaN(total)) return { error: "Total amount must be a number (up to 2 decimals)" };
  if (Number.isNaN(advance)) return { error: "Advance paid must be a number (up to 2 decimals)" };
  if (total !== null && advance !== null && advance > total) {
    return { error: "Advance paid cannot be more than the total amount" };
  }
  const mode = PAYMENT_MODES.includes(pick("payment_mode") || "") ? (pick("payment_mode") || "") : "";
  const ref = String(pick("payment_ref") || "").trim();
  if (ref.length > 60) return { error: "Transaction / cheque number must be under 60 characters" };

  // Only enforce the mode / number when payment details were actually touched,
  // so staff updating an older job's design or production status are never blocked.
  const touched = ["total_amount", "advance_paid", "payment_mode", "payment_ref"].some((k) => {
    if (b[k] === undefined) return false;
    if (k === "total_amount" || k === "advance_paid") return parseMoney(b[k]) !== parseMoney(old[k]);
    return String(b[k] || "").trim() !== String(old[k] || "").trim();
  });
  if (touched) {
    if ((advance || 0) > 0 && !mode) return { error: "Select the mode of payment" };
    if (REF_REQUIRED_MODES.includes(mode) && !ref) {
      return { error: mode === "Cheque" ? "Cheque number is required for cheque payments" : "Transaction number is required for online payments" };
    }
  }
  return { total, advance, mode, ref: mode === "Cash" ? "" : ref };
}

// Human-readable activity-log lines for payment changes.
export function paymentChanges(old, p) {
  const out = [];
  const money = (v) => (v === null || v === undefined || v === "" ? "—" : inr(parseMoney(v)));
  if (parseMoney(old.total_amount) !== p.total) out.push(`Total amount: ${money(old.total_amount)} → ${money(p.total)}`);
  if (parseMoney(old.advance_paid) !== p.advance) out.push(`Advance paid: ${money(old.advance_paid)} → ${money(p.advance)}`);
  if (String(old.payment_mode || "") !== p.mode) out.push(`Payment mode: ${old.payment_mode || "—"} → ${p.mode || "—"}`);
  if (String(old.payment_ref || "") !== p.ref) out.push(`${p.mode === "Cheque" ? "Cheque" : "Transaction"} no.: ${old.payment_ref || "—"} → ${p.ref || "—"}`);
  return out;
}
