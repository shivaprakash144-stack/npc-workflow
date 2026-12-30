import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

// Every payment of the signed-in branch, for the Excel reports.
export async function GET() {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const q = sql();
    const payments = await q`SELECT p.job_id, p.amount, p.mode, p.ref, p.note, p.paid_at, p.received_by, p.receipt_no, p.reversed_at, p.reversed_by, p.reverse_reason
      FROM payments p JOIN jobs j ON j.job_id = p.job_id WHERE j.branch=${sessionBranch(s)} ORDER BY p.job_id, p.id`;
    return NextResponse.json({ payments });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
