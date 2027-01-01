import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";
import { changeStock } from "@/lib/inventory";
import { findMachine } from "@/lib/machinesServer";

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
    const old = await q`SELECT machine FROM inventory WHERE id=${id}`;
    if (!old.length) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    // Stock entered before machines existed may stay without one
    const machine = b.machine === undefined || b.machine === old[0].machine ? old[0].machine : await findMachine(q, b.machine);
    if (machine === null) return NextResponse.json({ error: "Select the machine" }, { status: 400 });
    const dup = await q`SELECT id FROM inventory WHERE lower(machine)=lower(${machine}) AND lower(material)=lower(${material}) AND lower(size)=lower(${size}) AND id <> ${id}`;
    if (dup.length) return NextResponse.json({ error: "That material and size is already under this machine" }, { status: 409 });
    const rows = await q`WITH o AS (SELECT id, machine, quantity FROM inventory WHERE id=${id} FOR UPDATE), u AS (
        UPDATE inventory i SET machine=${machine}, material=${material}, size=${size}, quantity=${Number(qtyRaw)}, updated_at=now() FROM o WHERE i.id=o.id
        RETURNING i.id, i.machine, i.material, i.size, i.quantity, i.updated_at, i.quantity - o.quantity AS diff, o.machine AS was
      ), l AS (
        INSERT INTO inventory_log (item_id, material, size, kind, change, balance, reason, by_user)
        SELECT id, material, size, CASE WHEN diff > 0 THEN 'Edited (added)' WHEN diff < 0 THEN 'Edited (reduced)' ELSE 'Machine changed' END, diff, quantity,
          CASE WHEN machine <> was THEN 'Machine: ' || COALESCE(NULLIF(was, ''), 'none') || ' → ' || machine ELSE '' END, ${s.user}
        FROM u WHERE diff <> 0 OR machine <> was
      ) SELECT id, machine, material, size, quantity, updated_at FROM u`;
    if (!rows.length) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    return NextResponse.json({ ok: true, item: { ...rows[0], quantity: Number(rows[0].quantity) } });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

// { action: "add", quantity } puts new stock in; otherwise stock entered wrongly is reversed
// (quantity to take out + reason). Admin / manager only.
export async function POST(req, { params }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!["owner", "manager"].includes(s.role)) return NextResponse.json({ error: "Only the admin or manager can use Inventory" }, { status: 403 });
  try {
    await ensureSchema();
    const id = parseInt(params.id, 10);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "Invalid item" }, { status: 400 });
    const b = await req.json();
    const qty = Number(String(b.quantity ?? "").trim());
    const reason = String(b.reason || "").trim().slice(0, 200);
    const adding = b.action === "add";
    if (!Number.isFinite(qty) || qty <= 0) return NextResponse.json({ error: `Enter the quantity to ${adding ? "add" : "reverse"}` }, { status: 400 });
    if (!adding && !reason) return NextResponse.json({ error: "Enter the reason for reversing" }, { status: 400 });
    const r = await changeStock(sql(), id, adding ? qty : -qty, adding ? "Added" : "Reversed", reason, s.user);
    if (!r && adding) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    if (!r) return NextResponse.json({ error: "Quantity to reverse is more than the balance" }, { status: 400 });
    return NextResponse.json({ ok: true, quantity: Number(r.quantity) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
