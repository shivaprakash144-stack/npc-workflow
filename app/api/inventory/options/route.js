import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

// Read-only list for the job card's Material / Size dropdowns and balance line.
// Available to everyone who can open job cards (not the production role).
// Adding / editing stock stays on /api/inventory (admin + manager only).
export async function GET() {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const q = sql();
    const rows = await q`SELECT id, machine, material, size, quantity FROM inventory ORDER BY lower(material), lower(size)`;
    return NextResponse.json({ items: rows.map((r) => ({ id: r.id, machine: r.machine, material: r.material, size: r.size, quantity: Number(r.quantity) })) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
