// Finds the transaction / UTR / cheque number in the text read from a payment
// screenshot or PDF (GPay, PhonePe, Paytm, BHIM, bank apps, cheques).

// 12-digit UPI / IMPS reference, allowing the spaces some apps print inside it.
const D12 = /(?<![A-Za-z\d+])\d(?:[ -]?\d){11}(?![A-Za-z\d])/;
// Letters + digits id: PhonePe T2412…, NEFT/RTGS UTR SBIN5241…, GPay CICAg…
const ID = /\b(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,35}\b/;

const LABELS = [
  // the bank reference first: it is the one that shows on the shop's own statement
  [/\bUTR\b|UPI\s*(?:transaction|txn|ref(?:erence)?)\b|bank\s*ref(?:erence)?|\bRRN\b|IMPS\s*ref/i, true],
  [/google\s*transaction|transaction\s*(?:id|no|number|ref)|\btxn\s*(?:id|no)|\bref(?:erence)?\.?\s*(?:id|no|number)|order\s*id/i, false],
];
const LABEL_WORDS = /^(?:transaction|reference|completed|successful|successfully|google|payment|debited|credited|number|details)$/i;

// An all-digit bank reference is always 12 digits, so any other length is a misread.
function valueAfter(lines, i, end, bank) {
  // Same line first, then the next two lines (many apps print the value under the label).
  const chunks = [lines[i].slice(end), lines[i + 1] || "", lines[i + 2] || ""];
  for (let n = 0; n < chunks.length; n++) {
    // Stop when the next line is another label: its value is not ours.
    if (n > 0 && LABELS.some(([re]) => re.test(chunks[n]))) break;
    const d = chunks[n].match(D12);
    if (d) return d[0].replace(/\D/g, "");
    const m = chunks[n].match(ID);
    if (m && !LABEL_WORDS.test(m[0]) && !(/^\d+$/.test(m[0]) && (bank ? m[0].length !== 12 : m[0].length < 9))) return m[0];
  }
  return "";
}

const toLines = (text) => String(text || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

function bankRefMissed(text) {
  const lines = toLines(text);
  const hits = lines.map((l, i) => [l.match(LABELS[0][0]), i]).filter(([m]) => m);
  return hits.length > 0 && !hits.some(([m, i]) => valueAfter(lines, i, m.index + m[0].length, true));
}

// Returns every likely number, best first. The first one is filled in; the rest are offered.
export function findRefs(text, mode = "Online") {
  const lines = toLines(text);
  const found = [];
  const add = (v) => { if (v && v.length <= 60 && !found.includes(v)) found.push(v); };

  if (mode === "Cheque") {
    for (const l of lines) {
      const m = l.match(/(?:cheque|check|chq)\s*(?:no|number|#)?\.?\s*[:\-]?\s*(\d{6})\b/i);
      if (m) add(m[1]);
    }
    // The number line at the foot of a cheque starts with the 6-digit cheque number.
    for (const l of lines.slice().reverse()) {
      const m = l.match(/(?<!\d)(\d{6})(?!\d)\D{1,4}\d{9}(?!\d)/);
      if (m) add(m[1]);
    }
    return found;
  }

  for (const [re, bank] of LABELS) {
    lines.forEach((l, i) => {
      const m = l.match(re);
      if (m && (bank || !LABELS[0][0].test(l))) add(valueAfter(lines, i, m.index + m[0].length, bank));
    });
  }
  // No label could be read: a lone 12-digit number, unless it is a phone or account number.
  for (const l of lines) {
    if (/a\/?c|account|mobile|phone|\+\s?91/i.test(l)) continue;
    const m = l.match(D12);
    if (m) add(m[0].replace(/\D/g, ""));
  }
  return found;
}

// The same image is read twice at different sizes. A number is "sure" only when both
// readings agree; otherwise it is still offered, but staff are told to check every digit.
// Also not sure when the screenshot has a UPI / UTR line whose number could not be read.
export function agreeRefs(texts, mode) {
  const lists = texts.map((t) => findRefs(t, mode));
  const all = [...new Set(lists.flat())];
  const agreed = all.filter((r) => lists.every((l) => l.includes(r)));
  return { refs: [...agreed, ...all.filter((r) => !agreed.includes(r))], sure: agreed.length > 0 && (mode === "Cheque" || !texts.some(bankRefMissed)) };
}
