// Machines = the Production list in lib/machines.js + the ones a manager adds in Inventory.
import { MACHINE_TYPES } from "./machines";

const BUILT_IN = MACHINE_TYPES.filter((m) => m !== "Other");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

export async function listMachines(q) {
  const rows = await q`SELECT name FROM machines ORDER BY lower(name)`;
  const custom = rows.map((r) => r.name).filter((n) => !BUILT_IN.some((m) => same(m, n)));
  return { machines: [...BUILT_IN, ...custom], custom };
}

// The name exactly as listed, or null when there is no such machine.
export async function findMachine(q, name) {
  const n = String(name || "").trim();
  return (await listMachines(q)).machines.find((m) => same(m, n)) || null;
}
