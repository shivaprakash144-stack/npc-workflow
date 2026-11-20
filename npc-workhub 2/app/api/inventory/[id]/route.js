import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(req, { params }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!["owner", "manager"].includes(s.role)) return NextResponse.json({ error: "Only the admin or manager can use Inventory" }, { status: 403 });
  try {
    await ensureSchema();
    const id = parseInt(params.id, 10);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid item" }, { status: 400 });
    const b = await req.json();
    const material = String(b.material || "").trim();
    const size = String(b.size || "").trim();
    const qtyRaw = String(b.quantity ?? "").trim();
    if (!material) return NextResponse.json({ error: "Material is required" }, { status: 400 });
    if (qtyRaw === "" || !Number.isFinite(Number(qtyRaw)) || Number(qtyRaw) < 0) {
      return NextResponse.json({ error: "Quantity is required (a number, 0 or more)" }, { status: 400 });
    }
    const q = sql();
    const dup = await q`SELECT id FROM inventory WHERE lower(material)=lower(${material}) AND lower(size)=lower(${size}) AND id <> ${id}`;
    if (dup.length) return NextResponse.json({ error: "That material and size already exists" }, { status: 409 });
    const rows = await q`UPDATE inventory SET material=${material}, size=${size}, quantity=${Number(qtyRaw)}, updated_at=now() WHERE id=${id} RETURNING id, material, size, quantity, updated_at`;
    if (!rows.length) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    return NextResponse.json({ ok: true, item: { ...rows[0], quantity: Number(rows[0].quantity) } });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
