// WhatsApp Cloud API (Meta) — automatic "order ready" message.
// If the env variables are not set, the app silently skips auto-send
// and staff use the tap-to-send buttons instead. Nothing breaks.

export function waConfigured() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

// Sends the approved template. Returns { ok, detail }.
export async function sendOrderReadyWhatsApp({ mobile, customerName, jobId, product }) {
  if (!waConfigured()) return { ok: false, skipped: true };
  const phone10 = String(mobile || "").replace(/\D/g, "").slice(-10);
  if (phone10.length !== 10) return { ok: false, detail: "invalid mobile" };

  const url = `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`;
  const body = {
    messaging_product: "whatsapp",
    to: "91" + phone10,
    type: "template",
    template: {
      name: process.env.WHATSAPP_TEMPLATE || "order_ready",
      language: { code: process.env.WHATSAPP_LANG || "en_US" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: String(customerName || "Customer").slice(0, 60) },
            { type: "text", text: String(jobId || "") },
            { type: "text", text: String(product || "your order").slice(0, 60) },
          ],
        },
      ],
    },
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.messages) return { ok: true };
    return { ok: false, detail: data?.error?.message || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: e.message };
  }
}

// Payment receipt — Meta *Utility* template (transactional, approves fastest).
// Template name (default "payment_receipt"), body variables in order:
//   {{1}} customer name  {{2}} amount received  {{3}} payment mode
//   {{4}} job ID         {{5}} balance due
// plus one URL button whose dynamic part is the receipt token:
//   https://<your-domain>/r/{{1}}
export async function sendPaymentReceiptWhatsApp({ mobile, customerName, amount, mode, jobId, balance, token }) {
  if (!waConfigured()) return { ok: false, skipped: true };
  const phone10 = String(mobile || "").replace(/\D/g, "").slice(-10);
  if (phone10.length !== 10) return { ok: false, detail: "invalid mobile" };

  const url = `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`;
  const t = (v) => ({ type: "text", text: String(v) });
  const body = {
    messaging_product: "whatsapp",
    to: "91" + phone10,
    type: "template",
    template: {
      name: process.env.WHATSAPP_RECEIPT_TEMPLATE || "payment_receipt",
      language: { code: process.env.WHATSAPP_LANG || "en_US" },
      components: [
        {
          type: "body",
          parameters: [
            t(String(customerName || "Customer").slice(0, 60)),
            t(Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })),
            t(mode || "-"),
            t(jobId || ""),
            t(Number(balance || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })),
          ],
        },
        { type: "button", sub_type: "url", index: "0", parameters: [t(token)] },
      ],
    },
  };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.messages) return { ok: true };
    return { ok: false, detail: data?.error?.message || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: e.message };
  }
}
