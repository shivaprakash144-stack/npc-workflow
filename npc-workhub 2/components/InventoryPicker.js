"use client";

import { useEffect, useMemo, useState } from "react";
import { Field } from "@/components/Field";

// Material + Size dropdowns on the job card, fed from Inventory.
//   itemId     – selected inventory item id (or null/"")
//   onChange   – called with the item id (number) or null
//   qty        – the job's quantity (to warn when stock is short)
//   appliedQty – stock this job has ALREADY taken from the selected item (job detail page)
// Shows the current balance as soon as a material (and size, if it has one) is chosen.
export default function InventoryPicker({ itemId, onChange, qty, appliedQty = 0 }) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/inventory/options", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (alive) setItems(d.items || []); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  const selected = useMemo(() => (items || []).find((i) => i.id === Number(itemId)) || null, [items, itemId]);
  const materials = useMemo(() => [...new Set((items || []).map((i) => i.material))], [items]);
  const [material, setMaterial] = useState("");

  // Keep the Material dropdown in step with the selected item
  useEffect(() => { if (selected) setMaterial(selected.material); }, [selected]);

  const sizes = useMemo(() => (items || []).filter((i) => i.material === material), [items, material]);
  const hasSizes = sizes.some((s) => s.size);

  function pickMaterial(m) {
    setMaterial(m);
    if (!m) return onChange(null);
    const opts = (items || []).filter((i) => i.material === m);
    // A material with a single entry (or only a no-size entry) is selected straight away
    if (opts.length === 1) onChange(opts[0].id);
    else onChange(null);
  }

  if (failed) return null;
  if (items && items.length === 0) return null; // nothing in Inventory yet — keep the job card unchanged

  const need = Number(String(qty ?? "").replace(/,/g, "")) || 0;
  const extra = Math.max(0, need - (selected ? Number(appliedQty) || 0 : 0));
  const short = selected && extra > selected.quantity;

  return (
    <>
      <Field label="Material (from Inventory)">
        <select value={material} onChange={(e) => pickMaterial(e.target.value)}>
          <option value="">— Not set —</option>
          {materials.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </Field>
      <Field label="Size">
        <select
          value={selected ? String(selected.id) : ""}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
          disabled={!material || sizes.length === 0}
        >
          <option value="">{!material ? "Select material first" : hasSizes ? "— Select size —" : "— No size —"}</option>
          {sizes.map((s) => <option key={s.id} value={s.id}>{s.size || "No size"}</option>)}
        </select>
      </Field>
      {material && !selected && hasSizes && (
        <div className="full muted" style={{ fontSize: 13 }}>Select a size to see the balance.</div>
      )}
      {selected && (
        <div className="full">
          <span className={`pill ${selected.quantity <= 0 ? "pill-red" : "pill-key"}`}>Balance in inventory: {selected.quantity}</span>
          {short && (
            <div className="alert alert-error" style={{ marginTop: 8 }}>
              Only {selected.quantity} in stock — this job needs {extra} more. The balance will go negative if you save.
            </div>
          )}
        </div>
      )}
    </>
  );
}
