"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import { Field, Text } from "@/components/Field";
import { downloadRowsAsExcel } from "@/lib/exportExcel";
import { formatStamp } from "@/lib/status";

const emptyForm = { machine: "", material: "", size: "", quantity: "" };
const NO_MACHINE = "Not linked to a machine";

// Machine, Material, Size, Quantity: used to add stock and to edit it.
function StockForm({ form, set, machines, materials, error, busy, onCancel, onSave, saveLabel, lockMachine }) {
  const on = (k) => (v) => set((f) => ({ ...f, [k]: v }));
  return (
    <>
      <div className="form-grid">
        {!lockMachine && (
          <Field label="Machine *" full>
            <select value={form.machine} onChange={(e) => on("machine")(e.target.value)}>
              <option value="">— Select machine —</option>
              {machines.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
        )}
        <Field label="Material *" full>
          <Text value={form.material} onChange={on("material")} placeholder="Pick from the list or type a new one" list="inv-materials" />
          <datalist id="inv-materials">{materials.map((m) => <option key={m} value={m} />)}</datalist>
        </Field>
        <Field label="Size (optional)"><Text value={form.size} onChange={on("size")} placeholder="8x4 ft" /></Field>
        <Field label="Quantity *"><Text value={form.quantity} onChange={(v) => on("quantity")(v.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="50" /></Field>
      </div>
      {error && <div className="alert alert-error" style={{ marginTop: 10 }}>{error}</div>}
      <div className="btn-row" style={{ marginTop: 14 }}>
        <button className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" style={{ marginTop: 10 }} onClick={onSave} disabled={busy}>{busy ? "Saving…" : saveLabel}</button>
      </div>
    </>
  );
}

export default function InventoryPage() {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [machines, setMachines] = useState({ machines: [], custom: [] });
  const [adding, setAdding] = useState(null); // null, "top" (the + button) or a machine name
  const [newMachine, setNewMachine] = useState(null); // text while adding a machine
  const [open, setOpen] = useState({}); // machine name → shown
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [edit, setEdit] = useState(emptyForm);
  const [busy, setBusy] = useState(false);

  const [rev, setRev] = useState(null); // { id, action: "add" | "reverse", quantity, reason }
  const [log, setLog] = useState([]);
  const [openLog, setOpenLog] = useState(null);

  const fetchLog = useCallback(async () => {
    const res = await fetch("/api/inventory/log", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not load the stock history");
    return data.log;
  }, []);

  const load = useCallback(async () => {
    const [res, mr] = await Promise.all([fetch("/api/inventory", { cache: "no-store" }), fetch("/api/machines", { cache: "no-store" })]);
    if (res.status === 401) return router.replace("/login");
    if (res.status === 403) return router.replace("/");
    const data = await res.json();
    if (!res.ok) setError(data.error || "Could not load inventory");
    else {
      if (mr.ok) setMachines(await mr.json());
      setItems(data.items);
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  function flash(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  function startAdd(where) {
    setAdding(where);
    setForm({ ...emptyForm, machine: where === "top" ? "" : where });
    setEditId(null);
    setError("");
  }

  async function saveMachine(method, name) {
    setBusy(true);
    setError("");
    const res = await fetch("/api/machines", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not save the machine");
    setMachines(data);
    setNewMachine(null);
    if (method === "DELETE") return flash("Machine removed");
    setOpen((o) => ({ ...o, [data.name]: true }));
    startAdd(data.name);
    flash("Machine added · now add its material");
  }

  function validate(f, needMachine = true) {
    if (needMachine && !f.machine) return "Select the machine";
    if (!f.material.trim()) return "Material is required";
    if (String(f.quantity).trim() === "" || !Number.isFinite(Number(f.quantity)) || Number(f.quantity) < 0) {
      return "Quantity is required (a number, 0 or more)";
    }
    return null;
  }

  async function add() {
    const bad = validate(form);
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not save");
    setOpen((o) => ({ ...o, [form.machine]: true }));
    setAdding(null);
    flash("Inventory item added");
    load();
  }

  function startEdit(it) {
    setEditId(it.id);
    setAdding(null);
    setEdit({ machine: it.machine, material: it.material, size: it.size, quantity: String(it.quantity) });
    setError("");
  }

  async function saveEdit() {
    const bad = validate(edit, false);
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    const res = await fetch(`/api/inventory/${editId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(edit),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not save");
    setEditId(null);
    flash("Inventory updated");
    load();
  }

  async function changeQty() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/inventory/${rev.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rev),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not change the quantity");
    setRev(null);
    setOpenLog(null);
    flash(`${rev.action === "add" ? "Added" : "Reversed"} · balance is now ${data.quantity}`);
    load();
  }

  async function toggleLog(id) {
    if (openLog === id) return setOpenLog(null);
    try { setLog(await fetchLog()); setOpenLog(id); } catch (e) { setError(e.message); }
  }

  async function downloadReport() {
    setError("");
    try {
      const all = await fetchLog();
      const machineOf = new Map(filtered.map((i) => [i.id, i.machine]));
      const moves = all.filter((l) => machineOf.has(l.item_id)).map((l) => ({
        "Date": formatStamp(l.created_at), "Machine": machineOf.get(l.item_id), "Material": l.material, "Size": l.size, "Type": l.kind,
        "Quantity Change": l.change, "Balance After": l.balance, "Job ID": l.job_id, "Reason": l.reason, "Done By": l.by_user,
      }));
      const sum = (id, test) => all.filter((l) => l.item_id === id && test(l)).reduce((t, l) => t + l.change, 0);
      const stock = filtered.map((i) => ({
        "Machine": i.machine, "Material": i.material, "Size": i.size, "Balance": i.quantity,
        "Used in Jobs": -sum(i.id, (l) => l.job_id) || 0,
        "Reversed": -sum(i.id, (l) => l.kind === "Reversed") || 0,
        "Last Updated": i.updated_at ? formatStamp(i.updated_at) : "",
      }));
      await downloadRowsAsExcel(stock, "Stock", "NPC-Inventory", [
        { name: "Stock changes", rows: moves },
        { name: "Reversed", rows: moves.filter((m) => m.Type === "Reversed") },
      ]);
    } catch (e) { setError(e.message); }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = items || [];
    if (!q) return l;
    return l.filter((i) => i.machine.toLowerCase().includes(q) || i.material.toLowerCase().includes(q) || (i.size || "").toLowerCase().includes(q));
  }, [items, query]);

  const materials = useMemo(() => [...new Set((items || []).map((i) => i.material))].sort((a, b) => a.localeCompare(b)), [items]);

  // One block per machine: those holding stock first, older stock without a machine on top.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const of = (m) => filtered.filter((i) => i.machine === m);
    const list = machines.machines.map((name) => ({ name, items: of(name) }));
    const old = of("");
    return [
      ...(old.length ? [{ name: "", items: old }] : []),
      ...list.filter((g) => g.items.length),
      ...list.filter((g) => !g.items.length && (!q || g.name.toLowerCase().includes(q))),
    ];
  }, [filtered, machines, query]);

  const stockForm = (lockMachine) => (
    <StockForm form={form} set={setForm} machines={machines.machines} materials={materials} error={error} busy={busy} lockMachine={lockMachine}
      onCancel={() => { setAdding(null); setError(""); }} onSave={add} saveLabel="Save item" />
  );

  const renderItem = (it) => (
      <div className="list-row" key={it.id}>
        {editId === it.id ? (
          <>
            <StockForm form={edit} set={setEdit} machines={machines.machines} materials={materials} error={error} busy={busy}
              onCancel={() => { setEditId(null); setError(""); }} onSave={saveEdit} saveLabel="Save" />
          </>
        ) : (
          <>
            <div className="row-top">
              <span className="row-title" style={{ marginTop: 0 }}>{it.material}</span>
              <span className={`pill ${it.quantity < 0 ? "pill-red" : it.quantity === 0 ? "pill-yellow" : "pill-key"}`}>Balance {it.quantity}</span>
            </div>
            <div className="row-sub">{it.size ? `Size ${it.size}` : "No size"}</div>
            {it.updated_at && <div className="row-sub">Last updated {formatStamp(it.updated_at)}</div>}
            <div className="btn-row inv-actions" style={{ marginTop: 10 }}>
              <button className="btn-ghost edit-only" onClick={() => { setRev({ id: it.id, action: "add", quantity: "", reason: "" }); setError(""); }}>+ Add quantity</button>
              <button className="btn-ghost edit-only" onClick={() => startEdit(it)}>Edit</button>
              {it.quantity > 0 && <button className="btn-ghost edit-only" onClick={() => { setRev({ id: it.id, action: "reverse", quantity: "", reason: "" }); setError(""); }}>Reverse</button>}
              <button className="btn-ghost" onClick={() => toggleLog(it.id)}>{openLog === it.id ? "Hide history" : "History"}</button>
            </div>
            {rev?.id === it.id && (
              <div style={{ marginTop: 10 }}>
                <div className="form-grid">
                  <Field label={rev.action === "add" ? "Quantity to add *" : "Quantity to reverse *"}><Text value={rev.quantity} onChange={(v) => setRev((r) => ({ ...r, quantity: v.replace(/[^0-9.]/g, "") }))} inputMode="decimal" placeholder={rev.action === "add" ? "New stock received" : "Extra quantity entered"} /></Field>
                  <Field label="Balance after"><div className="text-input" style={{ fontWeight: 700 }}>{Math.round((it.quantity + (rev.action === "add" ? 1 : -1) * (Number(rev.quantity) || 0)) * 1000) / 1000}</div></Field>
                  <Field label={rev.action === "add" ? "Remarks (optional)" : "Reason *"} full><Text value={rev.reason} onChange={(v) => setRev((r) => ({ ...r, reason: v }))} maxLength={200} placeholder={rev.action === "add" ? "e.g. Supplier bill no." : "e.g. Entered 100 instead of 10"} /></Field>
                </div>
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button className="btn-ghost" onClick={() => setRev(null)} disabled={busy}>Cancel</button>
                  <button className="btn-ghost" style={rev.action === "add" ? { borderColor: "var(--ink)", fontWeight: 700 } : { color: "var(--red)", borderColor: "var(--red)" }} onClick={changeQty}
                    disabled={busy || !(Number(rev.quantity) > 0) || (rev.action !== "add" && (Number(rev.quantity) > it.quantity || !rev.reason.trim()))}>{busy ? "Saving…" : rev.action === "add" ? "Add to stock" : "Reverse stock"}</button>
                </div>
              </div>
            )}
            {openLog === it.id && log.filter((l) => l.item_id === it.id).slice(0, 20).map((l) => (
              <div className="row-sub" key={l.id} style={{ marginTop: 6, color: l.kind === "Reversed" ? "var(--red)" : undefined }}>
                {formatStamp(l.created_at)} · {l.kind} {l.change > 0 ? "+" : ""}{l.change} · balance {l.balance}
                {l.job_id ? ` · ${l.job_id}` : ""}{l.by_user ? ` · ${l.by_user}` : ""}{l.reason ? ` · ${l.reason}` : ""}
              </div>
            ))}
          </>
        )}
      </div>
  );

  return (
    <Shell title="Inventory">
      {toast && <div className="toast">{toast}</div>}
      {error && !adding && editId === null && <div className="alert alert-error" style={{ marginTop: 14 }}>{error}</div>}

      {adding === "top" && (
        <section className="section-card" style={{ marginTop: 16 }}>
          <div className="section-title"><span className="sec-dot" style={{ background: "var(--cyan)" }} />Add inventory</div>
          {stockForm(false)}
        </section>
      )}

      <section className="section">
        <div className="search-wrap">
          <span className="search-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
          <input className="search-input" placeholder="Search machine, material or size" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>

        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn-ghost edit-only" style={{ fontWeight: 700 }} onClick={() => { setNewMachine(""); setError(""); }}>+ Add machine</button>
          <button className="btn-ghost" style={{ fontWeight: 700 }} onClick={downloadReport} disabled={!filtered.length}>⬇ Download stock report (Excel)</button>
        </div>

        {newMachine !== null && (
          <div className="section-card">
            <Field label="Machine name *"><Text value={newMachine} onChange={setNewMachine} maxLength={80} placeholder="e.g. Roland VG3 Printer" autoFocus /></Field>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button className="btn-ghost" onClick={() => { setNewMachine(null); setError(""); }} disabled={busy}>Cancel</button>
              <button className="btn-ghost" style={{ borderColor: "var(--ink)", fontWeight: 700 }} onClick={() => saveMachine("POST", newMachine)} disabled={busy || !newMachine.trim()}>{busy ? "Saving…" : "Save machine"}</button>
            </div>
          </div>
        )}

        {!items && !error && <div className="spinner" />}
        {items && groups.length === 0 && <div className="empty">Nothing matches that search.</div>}

        {items && groups.map((g) => {
          const shown = open[g.name] ?? (!!query.trim() || g.name === "");
          return (
            <div className="section-card" key={g.name || "none"}>
              <button type="button" className="inv-head" aria-expanded={shown} onClick={() => setOpen((o) => ({ ...o, [g.name]: !shown }))}>
                <span className="section-title"><span className="sec-dot" style={{ background: g.items.length ? "var(--cyan)" : "var(--line-strong)" }} />{g.name || NO_MACHINE}</span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className={`pill ${g.items.length ? "pill-cyan" : "pill-gray"}`}>{g.items.length ? `${g.items.length} item${g.items.length === 1 ? "" : "s"}` : "No stock"}</span>
                  <span aria-hidden="true">{shown ? "▲" : "▼"}</span>
                </span>
              </button>
              {shown && (
                <div style={{ marginTop: 10 }}>
                  {!g.name && <p className="muted" style={{ fontSize: 13 }}>Entered before machines were added. Tap Edit to choose the machine.</p>}
                  {g.items.map(renderItem)}
                  {g.name && (adding === g.name ? stockForm(true) : (
                    <div className="btn-row edit-only" style={{ marginTop: 10 }}>
                      <button className="btn-ghost" style={{ fontWeight: 700 }} onClick={() => startAdd(g.name)}>+ Add material</button>
                      {machines.custom.includes(g.name) && !(items || []).some((i) => i.machine === g.name) && (
                        <button className="btn-ghost" onClick={() => saveMachine("DELETE", g.name)} disabled={busy}>Remove machine</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {!adding && (
        <button className="fab" onClick={() => { startAdd("top"); window.scrollTo({ top: 0 }); }}>+ Add inventory</button>
      )}
    </Shell>
  );
}
