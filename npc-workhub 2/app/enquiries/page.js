"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import { Field, Select, Text, FileUpload, SelectWithOther } from "@/components/Field";
import ProductCategoryType from "@/components/ProductCategoryType";
import DateInput from "@/components/DateInput";
import DateFilterActions from "@/components/DateFilterActions";
import { downloadRowsAsExcel } from "@/lib/exportExcel";
import { ENQUIRY_STATUS, YES_NO, DESIGNERS, PRIORITY, ENQUIRY_MODE } from "@/lib/options";
import { formatStamp } from "@/lib/status";

const PER_PAGE = 50;
const FILTER_KEY = "npc_enquiries_filters";
const qDigitsOf = (raw) => {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
};

const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const empty = {
  customer_name: "", mobile: "", product_category: "", product_type: "", size_material: "", quantity: "",
  design_required: "No", ref_image: "", status: "New Enquiry",
  designer_name: "", priority: "Normal", enquiry_mode: "",
};

// Filters (search, chip, system, priority, page) are persisted to sessionStorage
// so they survive opening an enquiry and tapping Back, instead of resetting.
function loadSavedFilters() {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || "null"); } catch { return null; }
}

export default function EnquiriesPage() {
  const router = useRouter();
  const saved = loadSavedFilters();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [filter, setFilter] = useState(saved?.filter ?? "All");
  const [query, setQuery] = useState(saved?.query ?? "");
  const [from, setFrom] = useState(saved?.from ?? "");
  const [to, setTo] = useState(saved?.to ?? "");
  const [system, setSystem] = useState(saved?.system ?? "");
  const [prio, setPrio] = useState(saved?.prio ?? "All");
  const [page, setPage] = useState(saved?.page ?? 1);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  // Persist filters whenever they change (skip the very first render).
  useEffect(() => {
    if (!hydrated) return;
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({ filter, query, from, to, system, prio, page }));
  }, [hydrated, filter, query, from, to, system, prio, page]);

  // Only load what the page can show: last 30 days, or further back if From is earlier
  const fetchFrom = from && from < daysAgo(30) ? from : daysAgo(30);

  const load = useCallback(async () => {
    const res = await fetch(`/api/enquiries?from=${fetchFrom}`, { cache: "no-store" });
    if (res.status === 401) return router.replace("/login");
    const data = await res.json();
    if (!res.ok) setError(data.error || "Could not load enquiries");
    else setList(data.enquiries);
  }, [router, fetchFrom]);

  useEffect(() => { load(); }, [load]);

  // Refresh when the user returns to the app (min 2 min between refreshes)
  useEffect(() => {
    let last = Date.now();
    const maybe = () => {
      if (Date.now() - last > 120000) { last = Date.now(); load(); }
    };
    const onVis = () => { if (document.visibilityState === "visible") maybe(); };
    window.addEventListener("focus", maybe);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", maybe);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);


  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function save() {
    // Only name and mobile are mandatory
    if (!form.customer_name.trim()) return setError("Customer name is required");
    if (!/^\d{10}$/.test(form.mobile.trim())) return setError("Mobile number must be exactly 10 digits");
    setBusy(true);
    setError("");
    const res = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not save");
    setShowForm(false);
    setForm(empty);
    setToast(`Enquiry ${data.enquiry_id} created`);
    setTimeout(() => setToast(""), 2500);
    load();
  }

  const q = query.trim().toLowerCase();

  // Base list: search + system filter applied (chip counts computed on this)
  const baseList = useMemo(() => {
    let l = list || [];
    // Default view: last 30 days (set the From date to see older enquiries)
    if (from) l = l.filter((e) => String(e.created_at || "").slice(0, 10) >= from);
    else l = l.filter((e) => String(e.created_at || "").slice(0, 10) >= daysAgo(30));
    if (to) l = l.filter((e) => String(e.created_at || "").slice(0, 10) <= to);
    if (system) l = l.filter((e) => (e.designer_name || "") === system);
    if (prio !== "All") l = l.filter((e) => (e.priority || "Normal") === prio);
    if (q) {
      const qd = qDigitsOf(query);
      l = l.filter((e) =>
        (e.customer_name || "").toLowerCase().includes(q) ||
        (e.mobile || "").includes(q) ||
        (e.enquiry_id || "").toLowerCase().includes(q) ||
        (qd.length >= 4 && (e.mobile || "").includes(qd))
      );
    }
    return l;
  }, [list, q, from, to, system, prio]);

  const counts = useMemo(() => {
    const c = { All: baseList.length };
    for (const s of ENQUIRY_STATUS) c[s] = baseList.filter((e) => e.status === s).length;
    return c;
  }, [baseList]);

  const filtered = useMemo(() => {
    if (filter === "All") return baseList;
    return baseList.filter((e) => e.status === filter);
  }, [baseList, filter]);

  // Pagination: 30 per page
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const pageRows = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  // Excel export of exactly what the filters currently show (all pages)
  async function exportExcel() {
    const rows = filtered.map((e) => ({
      "Enquiry ID": e.enquiry_id,
      "Created": String(e.created_at || "").slice(0, 10),
      "Customer": e.customer_name,
      "Mobile": e.mobile,
      "Product Category": e.product_category || "",
      "Product Type": e.product_type || "",
      "Size / Material": e.size_material || "",
      "Quantity": e.quantity || "",
      "Design Required": e.design_required || "No",
      "Estimated Price": e.est_price || "",
      "Status": e.status,
      "System (Designer)": e.designer_name || "",
      "Priority": e.priority || "Normal",
      "Enquiry Mode": e.enquiry_mode || "",
      "Cancel Reason": e.cancel_reason || "",
      "Last Updated": e.updated_at ? formatStamp(e.updated_at) : "",
    }));
    await downloadRowsAsExcel(rows, "Enquiries", "NPC-Enquiries");
  }

  return (
    <Shell title="Enquiries">
      {toast && <div className="toast">{toast}</div>}
      {error && <div className="alert alert-error" style={{ marginTop: 14 }}>{error}</div>}

      {showForm && (
        <section className="section-card" style={{ marginTop: 16 }}>
          <div className="section-title"><span className="sec-dot" style={{ background: "var(--magenta)" }} />New enquiry</div>
          <div className="form-grid">
            <Field label="Customer name *" full><Text value={form.customer_name} onChange={(v) => set("customer_name", v)} placeholder="Ramesh Kumar" /></Field>
            <Field label="Mobile (10 digits) *"><Text value={form.mobile} onChange={(v) => set("mobile", v.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" placeholder="9840012345" /></Field>
            <Field label="Enquiry mode"><SelectWithOther value={form.enquiry_mode} onChange={(v) => set("enquiry_mode", v)} options={ENQUIRY_MODE} placeholder="Type the enquiry mode" /></Field>
            <div className="full">
              <ProductCategoryType
                categoryValue={form.product_category}
                typeValue={form.product_type}
                onChange={(c, t) => setForm((f) => ({ ...f, product_category: c, product_type: t }))}
              />
            </div>
            <Field label="Size / material"><Text value={form.size_material} onChange={(v) => set("size_material", v)} placeholder="10x6 ft flex" /></Field>
            <Field label="Quantity"><Text value={form.quantity} onChange={(v) => set("quantity", v)} inputMode="numeric" placeholder="100" /></Field>
            <Field label="Design required"><Select value={form.design_required} onChange={(v) => set("design_required", v)} options={YES_NO} /></Field>
            <Field label="Priority"><Select value={form.priority} onChange={(v) => set("priority", v)} options={PRIORITY} /></Field>
            <Field label="System (designer)"><Select value={form.designer_name} onChange={(v) => set("designer_name", v)} options={DESIGNERS} /></Field>
            <Field label="Status" full><Select value={form.status} onChange={(v) => set("status", v)} options={ENQUIRY_STATUS.filter((s) => s !== "Cancelled")} /></Field>
            <Field label="Reference image (optional, under 2 MB)" full>
              <FileUpload label="Upload reference image" value={form.ref_image} onChange={(v) => set("ref_image", v)} />
            </Field>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn-secondary" onClick={() => { setShowForm(false); setForm(empty); }}>Cancel</button>
            <button className="btn-primary" style={{ marginTop: 10 }} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save enquiry"}</button>
          </div>
        </section>
      )}

      <section className="section">
        <div className="search-wrap">
          <span className="search-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
          <input className="search-input" placeholder="Search name or mobile to check duplicates" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        </div>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <div>
            <label className="f-label">From date (default: last 30 days)</label>
            <DateInput value={from} onChange={(v) => { setFrom(v); setPage(1); }} />
          </div>
          <div>
            <label className="f-label">To date</label>
            <DateInput value={to} onChange={(v) => { setTo(v); setPage(1); }} />
          </div>
          <DateFilterActions
            hasDates={!!(from || to)}
            onClear={() => { setFrom(""); setTo(""); setPage(1); }}
            onDownload={exportExcel}
            canDownload={filtered.length > 0}
          />
          <div className="full">
            <label className="f-label">System (designer)</label>
            <select value={system} onChange={(e) => { setSystem(e.target.value); setPage(1); }}>
              {DESIGNERS.map((d) => <option key={d || "all"} value={d}>{d === "" ? "All systems" : d}</option>)}
            </select>
          </div>
        </div>
        <div className="chip-row">
          {["All", ...ENQUIRY_STATUS].map((s) => (
            <button key={s} className={`chip ${filter === s ? "active" : ""}`} onClick={() => { setFilter(s); setPage(1); }}>{s} ({counts[s] ?? 0})</button>
          ))}
        </div>
        <div className="eyebrow" style={{ marginTop: 10 }}>Priority</div>
        <div className="chip-row">
          {["All", "Urgent", "Normal"].map((p) => (
            <button key={p} className={`chip ${prio === p ? "active" : ""}`} onClick={() => { setPrio(p); setPage(1); }}>
              {p} ({p === "All" ? baseList.length : baseList.filter((e) => (e.priority || "Normal") === p).length})
            </button>
          ))}
        </div>
        {!list && <div className="spinner" />}
        {list && filtered.length === 0 && <div className="empty">No enquiries here. Tap “New enquiry” to add the first one.</div>}
        {pageRows.map((e) => (
          <Link href={`/enquiries/${e.enquiry_id}`} className="list-row" key={e.enquiry_id}>
            <div className="row-top">
              <span className="job-id">{e.enquiry_id}</span>
              <span style={{ display: "flex", gap: 6 }}>
                {e.priority === "Urgent" && <span className="pill pill-urgent">Urgent</span>}
                <span className={`pill ${e.status === "Confirmed" ? "pill-key" : e.status === "Cancelled" ? "pill-red" : e.status === "Quote Sent" ? "pill-cyan" : e.status === "Follow Up" ? "pill-yellow" : "pill-magenta"}`}>{e.status}</span>
              </span>
            </div>
            <div className="row-title">{e.customer_name}</div>
            <div className="row-sub">{[e.product_type, e.size_material, e.quantity && `Qty ${e.quantity}`, e.designer_name, e.enquiry_mode].filter(Boolean).join(" · ")}</div>
            {e.updated_at && <div className="row-sub">Last updated {formatStamp(e.updated_at)}</div>}
            {e.status !== "Cancelled" && (
              <div className="btn-row" style={{ marginTop: 10 }}>
                <span
                  className="btn-ghost"
                  role="button"
                  style={{ display: "inline-block", textAlign: "center" }}
                  onClick={(ev) => { ev.preventDefault(); router.push(`/jobs/new?enquiry=${e.enquiry_id}`); }}
                >Convert to job →</span>
              </div>
            )}
          </Link>
        ))}

        {pages > 1 && (
          <div className="chip-row" style={{ marginTop: 14, justifyContent: "center" }}>
            <button className="chip" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
              <button key={p} className={`chip ${p === page ? "active" : ""}`} onClick={() => setPage(p)}>Page {p}</button>
            ))}
            <button className="chip" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        )}
      </section>

      {!showForm && (
        <button className="fab" onClick={() => { setForm(empty); setShowForm(true); window.scrollTo({ top: 0 }); }}>+ New enquiry</button>
      )}
    </Shell>
  );
}
