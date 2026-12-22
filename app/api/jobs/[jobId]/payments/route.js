import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { sql, ensureSchema } from "@/lib/db";
import { checkNewPayment } from "@/lib/payment";
import { listPayments, recordPayment, removePayment } from "@/lib/paymentsServer";

export const dynamic = "force-dynamic";

import { businessFor } from "@/lib/branches";

// The job must belong to the signed-in branch.
async function ownJob(q, jobId, s) {
  const r = await q`SELECT job_id FROM jobs WHERE job_id=${jobId} AND branch=${sessionBranch(s)}`;
  return r.length > 0;
}

async function guard() {
  const s = await requireSession();
  if (!s) return { err: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  if (s.role === "production") return { err: NextResponse.json({ error: "Not allowed" }, { status: 403 }) };
  return { s };
}

export async function GET(_req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  try {
    await ensureSchema();
    const q = sql();
    if (!(await ownJob(q, params.jobId, g.s))) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    return NextResponse.json({ payments: await listPayments(q, params.jobId), business: businessFor(sessionBranch(g.s)) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

// Add a payment (Cash / Cheque / Online / Card). Sends the WhatsApp receipt automatically.
export async function POST(req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  try {
    await ensureSchema();
    const b = await req.json();
    const q = sql();
    const jr = await q`SELECT total_amount, bill_type FROM jobs WHERE job_id=${params.jobId} AND branch=${sessionBranch(g.s)}`;
    if (!jr.length) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const sum = await q`SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE job_id=${params.jobId}`;
    const chk = checkNewPayment(b, jr[0], Number(sum[0].paid));
    if (chk.error) return NextResponse.json({ error: chk.error }, { status: 400 });
    const r = await recordPayment(q, params.jobId, { ...chk, user: g.s.user });
    return NextResponse.json({
      ok: true, receipt: r.receipt, token: r.token, whatsapp: r.wa.skipped ? "not-configured" : r.wa.ok ? "sent" : "failed",
      payments: await listPayments(q, params.jobId),
      job: { payment_status: r.status, advance_paid: r.paid, history: r.history },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

// Remove a wrongly entered payment — admin / manager only.
export async function DELETE(req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  if (!["owner", "manager"].includes(g.s.role)) {
    return NextResponse.json({ error: "Only the admin or manager can remove a payment" }, { status: 403 });
  }
  try {
    await ensureSchema();
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Payment id required" }, { status: 400 });
    const q = sql();
    if (!(await ownJob(q, params.jobId, g.s))) return NextResponse.json({ error: "Job not found" }, { status: 404 });
    const r = await removePayment(q, params.jobId, id, g.s.user);
    return NextResponse.json({
      ok: true, payments: await listPayments(q, params.jobId),
      job: { payment_status: r.status, advance_paid: r.paid, history: r.history },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: e.message === "Payment not found" ? 404 : 502 });
  }
}
