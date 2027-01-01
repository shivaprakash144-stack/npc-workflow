import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";
import { findMachine, listMachines } from "@/lib/machinesServer";

export const dynamic = "force-dynamic";

const fail = (error, status) => NextResponse.json({ error }, { status });

// Everyone signed in needs the list: it fills the Machine type dropdown in Production.
export async function GET() {
  if (!(await requireSession())) return fail("Not signed in", 401);
  try {
    await ensureSchema();
    return NextResponse.json(await listMachines(sql()));
  } catch (e) {
    return fail(e.message, 502);
  }
}

async function change(req, run) {
  const s = await requireSession();
  if (!s) return fail("Not signed in", 401);
  if (!["owner", "manager"].includes(s.role)) return fail("Only the admin or manager can change machines", 403);
  try {
    await ensureSchema();
    const q = sql();
    const name = String((await req.json()).name || "").trim().replace(/\s+/g, " ");
    const bad = await run(q, name, s);
    return bad || NextResponse.json({ ok: true, name, ...(await listMachines(q)) });
  } catch (e) {
    return fail(e.message, 502);
  }
}

export async function POST(req) {
  return change(req, async (q, name, s) => {
    if (!name) return fail("Enter the machine name", 400);
    if (name.length > 80) return fail("Machine name must be under 80 characters", 400);
    // A job card stores its machines as a comma-separated list
    if (name.includes(",")) return fail("Machine name cannot contain a comma", 400);
    if (name.toLowerCase() === "other" || (await findMachine(q, name))) return fail("That machine is already in the list", 409);
    await q`INSERT INTO machines (name, added_by) VALUES (${name}, ${s.user || ""}) ON CONFLICT DO NOTHING`;
  });
}

// Only a machine added by hand, and only while no stock is kept under it.
export async function DELETE(req) {
  return change(req, async (q, name) => {
    const gone = await q`DELETE FROM machines m WHERE lower(m.name)=lower(${name})
      AND NOT EXISTS (SELECT 1 FROM inventory i WHERE lower(i.machine)=lower(m.name)) RETURNING name`;
    if (!gone.length) return fail("This machine has stock under it, or is part of the Production list", 400);
  });
}
