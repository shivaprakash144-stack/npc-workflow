// Inventory helpers shared by the job-card APIs.

// "100" -> 100, "" / "abc" / 0 / negative -> 0
export function parseQty(v) {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function toItemId(v) {
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const label = (r) => `${r.material}${r.size ? " · " + r.size : ""}`;
const fmt = (n) => String(Number(n));

async function adjust(q, id, delta) {
  // delta > 0 adds stock back, delta < 0 takes stock out
  const rows = await q`UPDATE inventory SET quantity = quantity + ${delta}, updated_at = now() WHERE id = ${id} RETURNING material, size, quantity`;
  return rows[0] || null;
}

// Brings the stock in line with what the job card now says.
//   applied = what this job has already taken from stock ({ itemId, qty })
//   desired = what it should take now ({ itemId, qty }); qty 0 = nothing (e.g. cancelled)
// Returns { applied, entries } — the new applied state to store on the job and
// human-readable lines for the job's activity history.
export async function reconcileJobStock(q, applied, desired) {
  const entries = [];
  const aId = toItemId(applied?.itemId);
  const aQty = Number(applied?.qty) || 0;
  const dId = toItemId(desired?.itemId);
  const dQty = dId ? Number(desired?.qty) || 0 : 0;
  const hadApplied = aId && aQty > 0;
  const wantApplied = dId && dQty > 0;

  if (!hadApplied && !wantApplied) return { applied: { itemId: null, qty: 0 }, entries };

  // Same item: only move the difference
  if (hadApplied && wantApplied && aId === dId) {
    const diff = dQty - aQty;
    if (diff === 0) return { applied: { itemId: aId, qty: aQty }, entries };
    const r = await adjust(q, aId, -diff);
    if (!r) {
      entries.push("Inventory item no longer exists — stock not changed");
      return { applied: { itemId: null, qty: 0 }, entries };
    }
    entries.push(diff > 0
      ? `Inventory: ${fmt(diff)} more taken from ${label(r)} (balance ${fmt(r.quantity)})`
      : `Inventory: ${fmt(-diff)} returned to ${label(r)} (balance ${fmt(r.quantity)})`);
    return { applied: { itemId: aId, qty: dQty }, entries };
  }

  // Different item (or one side empty): give back the old, take the new
  if (hadApplied) {
    const r = await adjust(q, aId, aQty);
    if (r) entries.push(`Inventory: ${fmt(aQty)} returned to ${label(r)} (balance ${fmt(r.quantity)})`);
  }
  if (wantApplied) {
    const r = await adjust(q, dId, -dQty);
    if (!r) {
      entries.push("Inventory item not found — stock not changed");
      return { applied: { itemId: null, qty: 0 }, entries };
    }
    entries.push(`Inventory: ${fmt(dQty)} taken from ${label(r)} (balance ${fmt(r.quantity)})`);
    return { applied: { itemId: dId, qty: dQty }, entries };
  }
  return { applied: { itemId: null, qty: 0 }, entries };
}
