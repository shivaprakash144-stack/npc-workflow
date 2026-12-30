// Public receipt page opened from the WhatsApp message button. No login: the long
// random token in the link is the access key, and it only shows this order's valid payments.
import BillDocument from "@/components/BillDocument";
import PrintButton from "@/components/PrintButton";
import RefreshOnReturn from "@/components/RefreshOnReturn";
import { sql, ensureSchema } from "@/lib/db";
import { businessFor } from "@/lib/branches";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment receipt", robots: { index: false, follow: false } };

export default async function ReceiptPage({ params }) {
  let job = null, payment = null, payments = [];
  try {
    const token = String(params.token || "");
    if (/^[a-f0-9]{24,32}$/.test(token)) {
      await ensureSchema();
      const q = sql();
      const pr = await q`SELECT id, job_id, amount, mode, ref, paid_at, receipt_no, reversed_at FROM payments WHERE token=${token}`;
      if (pr.length) {
        payment = pr[0];
        const jr = await q`SELECT job_id, customer_name, mobile, product_category, product_type, size_material, quantity, total_amount, discount, bill_type, delivery_date, order_date, created_at, branch FROM jobs WHERE job_id=${payment.job_id}`;
        job = jr[0] || null;
        payments = await q`SELECT id, amount, mode, ref, paid_at, receipt_no, reversed_at FROM payments WHERE job_id=${payment.job_id} ORDER BY id ASC`;
      }
    }
  } catch {}
  const business = businessFor(job?.branch);
  return (
    <main style={{ padding: 16, background: "#fbfaf6", minHeight: "100vh" }}>
      {job && payment
        ? <>
            <BillDocument kind="receipt" job={job} payment={payment} payments={payments} business={business} />
            <PrintButton />
            <RefreshOnReturn />
          </>
        : <p style={{ textAlign: "center", marginTop: 60 }}>This receipt link is not valid.</p>}
    </main>
  );
}
