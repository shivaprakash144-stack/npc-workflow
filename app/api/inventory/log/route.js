import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

// Every stock change, newest first: for the history on screen and the stock report.
export async function GET() {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!["owner", "manager", "viewer"].includes(s.role)) return NextResponse.json({ error: "Only the admin or manager can use Inventory" }, { status: 403 });
  try {
    await ensureSchema();
    const q = sql();
    const rows = await q`SELECT id, item_id, material, size, kind, change, balance, job_id, reason, by_user, created_at FROM inventory_log ORDER BY id DESC`;
    return NextResponse.json({ log: rows.map((r) => ({ ...r, change: Number(r.change), balance: Number(r.balance) })) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
