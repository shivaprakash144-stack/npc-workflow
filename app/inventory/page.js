"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import { Field, Text } from "@/components/Field";
import { formatStamp } from "@/lib/status";

const emptyForm = { material: "", size: "", quantity: "" };

export default function InventoryPage() {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [edit, setEdit] = useState(emptyForm);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/inventory", { cache: "no-store" });
    if (res.status === 401) return router.replace("/login");
    if (res.status === 403) return router.replace("/");
    const data = await res.json();
    if (!res.ok) setError(data.error || "Could not load inventory");
    else setItems(data.items);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  function flash(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  function validate(f) {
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
    setForm(emptyForm);
    setShowForm(false);
    flash("Inventory item added");
    load();
  }

  function startEdit(it) {
    setEditId(it.id);
    setEdit({ material: it.material, size: it.size, quantity: String(it.quantity) });
    setError("");
  }

  async function saveEdit() {
    const bad = validate(edit);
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = items || [];
    if (!q) return l;
    return l.filter((i) => i.material.toLowerCase().includes(q) || (i.size || "").toLowerCase().includes(q));
  }, [items, query]);

  return (
    <Shell title="Inventory">
      {toast && <div className="toast">{toast}</div>}
      {error && <div className="alert alert-error" style={{ marginTop: 14 }}>{error}</div>}

      {showForm && (
        <section className="section-card" style={{ marginTop: 16 }}>
          <div className="section-title"><span className="sec-dot" style={{ background: "var(--cyan)" }} />Add inventory</div>
          <div className="form-grid">
            <Field label="Material *" full><Text value={form.material} onChange={(v) => setForm((f) => ({ ...f, material: v }))} placeholder="Acrylic sheet 3mm" /></Field>
            <Field label="Size (optional)"><Text value={form.size} onChange={(v) => setForm((f) => ({ ...f, size: v }))} placeholder="8x4 ft" /></Field>
            <Field label="Quantity *"><Text value={form.quantity} onChange={(v) => setForm((f) => ({ ...f, quantity: v.replace(/[^0-9.]/g, "") }))} inputMode="decimal" placeholder="50" /></Field>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn-secondary" onClick={() => { setShowForm(false); setForm(emptyForm); setError(""); }}>Cancel</button>
            <button className="btn-primary" style={{ marginTop: 10 }} onClick={add} disabled={busy}>{busy ? "Saving…" : "Save item"}</button>
          </div>
        </section>
      )}

      <section className="section">
        <div className="search-wrap">
          <span className="search-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
          <input className="search-input" placeholder="Search material or size" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>

        {!items && !error && <div className="spinner" />}
        {items && filtered.length === 0 && <div className="empty">{items.length === 0 ? "No inventory yet. Tap “Add inventory” to add the first item." : "Nothing matches that search."}</div>}

        {filtered.map((it) => (
          <div className="list-row" key={it.id}>
            {editId === it.id ? (
              <>
                <div className="form-grid">
                  <Field label="Material *" full><Text value={edit.material} onChange={(v) => setEdit((f) => ({ ...f, material: v }))} /></Field>
                  <Field label="Size (optional)"><Text value={edit.size} onChange={(v) => setEdit((f) => ({ ...f, size: v }))} /></Field>
                  <Field label="Quantity *"><Text value={edit.quantity} onChange={(v) => setEdit((f) => ({ ...f, quantity: v.replace(/[^0-9.]/g, "") }))} inputMode="decimal" /></Field>
                </div>
                <div className="btn-row" style={{ marginTop: 12 }}>
                  <button className="btn-secondary" onClick={() => { setEditId(null); setError(""); }}>Cancel</button>
                  <button className="btn-primary" style={{ marginTop: 10 }} onClick={saveEdit} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                </div>
              </>
            ) : (
              <>
                <div className="row-top">
                  <span className="row-title" style={{ marginTop: 0 }}>{it.material}</span>
                  <span className={`pill ${it.quantity < 0 ? "pill-red" : it.quantity === 0 ? "pill-yellow" : "pill-key"}`}>Balance {it.quantity}</span>
                </div>
                <div className="row-sub">{it.size ? `Size ${it.size}` : "No size"}</div>
                {it.updated_at && <div className="row-sub">Last updated {formatStamp(it.updated_at)}</div>}
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn-ghost edit-only" onClick={() => startEdit(it)}>Edit</button>
                </div>
              </>
            )}
          </div>
        ))}
      </section>

      {!showForm && (
        <button className="fab" onClick={() => { setShowForm(true); setError(""); window.scrollTo({ top: 0 }); }}>+ Add inventory</button>
      )}
    </Shell>
  );
}
