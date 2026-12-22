// Public receipt page opened from the WhatsApp message button. No login: the long
// random token in the link is the access key, and it only shows this one payment.
import BillDocument from "@/components/BillDocument";
import PrintButton from "@/components/PrintButton";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment receipt", robots: { index: false, follow: false } };

export default async function ReceiptPage({ params }) {
  let job = null, payment = null, payments = [];
  try {
    const token = String(params.token || "");
    if (/^[a-f0-9]{24,32}$/.test(token)) {
      await ensureSchema();
      const q = sql();
      const pr = await q`SELECT id, job_id, amount, mode, ref, paid_at, receipt_no FROM payments WHERE token=${token}`;
      if (pr.length) {
        payment = pr[0];
        const jr = await q`SELECT job_id, customer_name, mobile, product_category, product_type, size_material, quantity, total_amount, bill_type, delivery_date, order_date, created_at FROM jobs WHERE job_id=${payment.job_id}`;
        job = jr[0] || null;
        payments = await q`SELECT id, amount FROM payments WHERE job_id=${payment.job_id}`;
      }
    }
  } catch {}
  const business = {
    name: process.env.BUSINESS_NAME || "NPC – New Print Creations",
    address: process.env.BUSINESS_ADDRESS || "", phone: process.env.BUSINESS_PHONE || "", gstin: process.env.BUSINESS_GSTIN || "",
  };
  return (
    <main style={{ padding: 16, background: "#fbfaf6", minHeight: "100vh" }}>
      {job && payment
        ? <>
            <BillDocument kind="receipt" job={job} payment={payment} payments={payments} business={business} />
            <PrintButton />
          </>
        : <p style={{ textAlign: "center", marginTop: 60 }}>This receipt link is not valid.</p>}
    </main>
  );
}
