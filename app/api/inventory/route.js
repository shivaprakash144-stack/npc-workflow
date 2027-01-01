import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";
import { findMachine } from "@/lib/machinesServer";

export const dynamic = "force-dynamic";

// Inventory management: owner (admin) and manager only.
async function guard(readOnlyOk = false) {
  const s = await requireSession();
  if (!s) return { err: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  if (!(["owner", "manager"].includes(s.role) || (readOnlyOk && s.role === "viewer"))) return { err: NextResponse.json({ error: "Only the admin or manager can use Inventory" }, { status: 403 }) };
  return { s };
}

const shape = (r) => ({ id: r.id, machine: r.machine, material: r.material, size: r.size, quantity: Number(r.quantity), updated_at: r.updated_at });

export async function GET() {
  const g = await guard(true); // viewer (read-only) may look, never change
  if (g.err) return g.err;
  try {
    await ensureSchema();
    const q = sql();
    const rows = await q`SELECT id, machine, material, size, quantity, updated_at FROM inventory ORDER BY lower(material), lower(size)`;
    return NextResponse.json({ items: rows.map(shape) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

export async function POST(req) {
  const g = await guard();
  if (g.err) return g.err;
  try {
    await ensureSchema();
    const b = await req.json();
    const material = String(b.material || "").trim();
    const size = String(b.size || "").trim();
    const qtyRaw = String(b.quantity ?? "").trim();
    if (!material) return NextResponse.json({ error: "Material is required" }, { status: 400 });
    if (qtyRaw === "" || !Number.isFinite(Number(qtyRaw)) || Number(qtyRaw) < 0) {
      return NextResponse.json({ error: "Quantity is required (a number, 0 or more)" }, { status: 400 });
    }
    const q = sql();
    const machine = await findMachine(q, b.machine);
    if (!machine) return NextResponse.json({ error: "Select the machine" }, { status: 400 });
    const dup = await q`SELECT id FROM inventory WHERE lower(machine)=lower(${machine}) AND lower(material)=lower(${material}) AND lower(size)=lower(${size})`;
    if (dup.length) {
      return NextResponse.json({ error: "That material and size is already under this machine — use “Add quantity” on it" }, { status: 409 });
    }
    const rows = await q`WITH i AS (
        INSERT INTO inventory (machine, material, size, quantity) VALUES (${machine}, ${material}, ${size}, ${Number(qtyRaw)}) RETURNING id, machine, material, size, quantity, updated_at
      ), l AS (
        INSERT INTO inventory_log (item_id, material, size, kind, change, balance, by_user) SELECT id, material, size, 'Added', quantity, quantity, ${g.s.user} FROM i
      ) SELECT * FROM i`;
    return NextResponse.json({ ok: true, item: shape(rows[0]) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
