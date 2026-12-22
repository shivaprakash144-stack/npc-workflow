"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { billTotals, balanceOf } from "@/lib/payment";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import DateInput from "@/components/DateInput";
import DateFilterActions from "@/components/DateFilterActions";
import { downloadRowsAsExcel } from "@/lib/exportExcel";
import { ORDER_STATUS, DESIGNERS } from "@/lib/options";
import { stagePill, formatStamp } from "@/lib/status";

const PER_PAGE = 50;
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const todayStr = () => new Date().toISOString().slice(0, 10);
const qDigitsOf = (raw) => {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
};
const active = (j) => !["Delivered", "Cancelled"].includes(j.order_status);
const FILTER_KEY = "npc_jobs_filters";
function loadSavedFilters() {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || "null"); } catch { return null; }
}

// Filter chips: label + matching rule (counts are shown on every chip)
const CHIPS = [
  { key: "All", fn: (j) => !j.production_complete },
  { key: "Today delivery", fn: (j) => j.delivery_date && String(j.delivery_date).slice(0, 10) === todayStr() && active(j) },
  { key: "Overdue", fn: (j) => j.delivery_date && String(j.delivery_date).slice(0, 10) < todayStr() && active(j) },
  ...ORDER_STATUS.map((s) => ({ key: s, fn: (j) => String(j.order_status || "").trim().toLowerCase() === s.toLowerCase() })),
  { key: "Review Pending", fn: (j) => j.order_status === "Delivered" && !j.review_done },
  { key: "Completed", fn: (j) => !!j.production_complete },
  { key: "Hold", fn: (j) => j.design_status === "Hold" },
];

// These four chips always stay capped to the last 30 days (by order date),
// regardless of whatever From/To range is set for the rest of the list —
// their all-time totals aren't useful to browse here.
const RECENT_ONLY_CHIPS = new Set(["Delivered", "Cancelled", "Review Pending", "Completed"]);

export default function JobsPage() {
  const router = useRouter();
  const saved = loadSavedFilters();
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState(saved?.query ?? "");
  const [filter, setFilter] = useState(saved?.filter ?? "All");
  const [from, setFrom] = useState(saved?.from ?? "");
  const [to, setTo] = useState(saved?.to ?? "");
  const [system, setSystem] = useState(saved?.system ?? "");
  const [page, setPage] = useState(saved?.page ?? 1);
  const [busyId, setBusyId] = useState("");
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  useEffect(() => {
    if (!hydrated) return;
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({ query, filter, from, to, system, page }));
  }, [hydrated, query, filter, from, to, system, page]);

  const load = useCallback(async () => {
    const res = await fetch("/api/jobs", { cache: "no-store" });
    if (res.status === 401) return router.replace("/login");
    if (res.status === 403) return router.replace("/production");
    const data = await res.json();
    if (!res.ok) setError(data.error || "Could not load jobs");
    else setJobs(data.jobs);
  }, [router]);

  useEffect(() => {
    load();
    const t = setInterval(load, 300000); // 5 min — reduces database network transfer
    return () => clearInterval(t);
  }, [load]);

  // Refresh when the user returns to the app (min 60s between refreshes)
  useEffect(() => {
    let last = Date.now();
    const maybe = () => {
      if (Date.now() - last > 60000) { last = Date.now(); load(); }
    };
    const onVis = () => { if (document.visibilityState === "visible") maybe(); };
    window.addEventListener("focus", maybe);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", maybe);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);


  // Base list: search + dates + system applied (chip counts are computed on this)
  const baseList = useMemo(() => {
    let list = jobs || [];
    // Default view: last 30 days (set the From date to see older jobs)
    if (from) list = list.filter((j) => (j.order_date || "").slice(0, 10) >= from);
    else list = list.filter((j) => (j.order_date || "").slice(0, 10) >= daysAgo(30));
    if (to) list = list.filter((j) => (j.order_date || "").slice(0, 10) <= to);
    if (system) list = list.filter((j) => (j.designer_name || "") === system);
    const q = query.trim().toLowerCase();
    const qd = qDigitsOf(query);
    if (q) {
      list = list.filter(
        (j) =>
          (j.job_id || "").toLowerCase().includes(q) ||
          (j.customer_name || "").toLowerCase().includes(q) ||
          (j.mobile || "").includes(q) ||
          (qd.length >= 4 && (j.mobile || "").includes(qd))
      );
    }
    return list;
  }, [jobs, query, from, to, system]);

  // Same as baseList, but always capped to the last 30 days regardless of
  // the From/To fields — used only for the always-recent chips above.
  const recentList = useMemo(() => {
    let list = jobs || [];
    list = list.filter((j) => (j.order_date || "").slice(0, 10) >= daysAgo(30));
    if (system) list = list.filter((j) => (j.designer_name || "") === system);
    const q = query.trim().toLowerCase();
    const qd = qDigitsOf(query);
    if (q) {
      list = list.filter(
        (j) =>
          (j.job_id || "").toLowerCase().includes(q) ||
          (j.customer_name || "").toLowerCase().includes(q) ||
          (j.mobile || "").includes(q) ||
          (qd.length >= 4 && (j.mobile || "").includes(qd))
      );
    }
    return list;
  }, [jobs, query, system]);

  const counts = useMemo(() => {
    const c = {};
    for (const ch of CHIPS) {
      const src = RECENT_ONLY_CHIPS.has(ch.key) ? recentList : baseList;
      c[ch.key] = src.filter(ch.fn).length;
    }
    return c;
  }, [baseList, recentList]);

  const filtered = useMemo(() => {
    const ch = CHIPS.find((c) => c.key === filter) || CHIPS[0];
    const src = RECENT_ONLY_CHIPS.has(filter) ? recentList : baseList;
    return src.filter(ch.fn);
  }, [baseList, recentList, filter]);

  // Pagination: 30 per page (skip on the very first render so a restored
  // page number from sessionStorage isn't immediately reset to 1)
  useEffect(() => { if (hydrated) setPage(1); }, [query, filter, from, to, system]);
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const pageRows = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  // Excel export of exactly what the filters/chip currently show (all pages)
  async function exportExcel() {
    const rows = filtered.map((j) => ({
      "Job ID": j.job_id,
      "Order Date": (j.order_date || "").slice(0, 10),
      "Customer": j.customer_name,
      "Mobile": j.mobile,
      "Product": j.product_category || "",
      "Product Type": j.product_type || "",
      "Size": j.size_material || "",
      "Quantity": j.quantity || "",
      "Work Type": j.work_type || "",
      "Machine Type": j.machine_type || "",
      "Designer": j.designer_name || "",
      "Design Required": j.design_required || "No",
      "Design Status": j.design_status || "",
      "Production Unit": j.production_unit || "",
      "Production Status": j.production_status || "",
      "Delivery Status": j.delivery_status || "",
      "Order Status": j.order_status,
      "Priority": j.priority || "Normal",
      "Delivery Date": j.delivery_date ? String(j.delivery_date).slice(0, 10) : "",
      "Payment": (j.payment_status || "").toLowerCase() === "yes" ? "Paid" : "Pending",
      "Bill Type": j.bill_type || "Non-GST",
      "Amount (before GST)": j.total_amount ?? "",
      "GST 18%": j.total_amount == null || j.total_amount === "" ? "" : billTotals(j.total_amount, j.bill_type).gst,
      "Bill Total": j.total_amount == null || j.total_amount === "" ? "" : billTotals(j.total_amount, j.bill_type).grand,
      "Received": j.advance_paid ?? "",
      "Balance": j.total_amount == null || j.total_amount === "" ? "" : balanceOf(j.total_amount, j.bill_type, j.advance_paid),
      "Payment Mode(s)": j.payment_mode || "",
      "Transaction / Cheque No(s)": j.payment_ref || "",
      "Google Review": j.order_status === "Delivered" ? (j.review_done ? "Done" : "Pending") : "",
      "Cancel Reason": j.cancel_reason || "",
      "Last Updated": j.updated_at ? formatStamp(j.updated_at) : "",
      "Notes": j.notes || "",
    }));
    await downloadRowsAsExcel(rows, "Jobs", "NPC-Jobs");
  }

  // ✓ Complete (same as Production page): marks production Ready + complete
  async function markComplete(e, j) {
    e.preventDefault();
    setBusyId(j.job_id);
    setError("");
    const res = await fetch(`/api/jobs/${encodeURIComponent(j.job_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...j,
        delivery_date: j.delivery_date ? String(j.delivery_date).slice(0, 10) : "",
        production_status: "Ready",
        production_complete: true,
        cancelled: false,
      }),
    });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) return setError(data.error || "Could not mark complete");
    setToast(`Completed · ${j.job_id} is now ${data.order_status}`);
    setTimeout(() => setToast(""), 2500);
    load();
  }

  return (
    <Shell title="Jobs">
      {toast && <div className="toast">{toast}</div>}
      {error && <div className="alert alert-error" style={{ marginTop: 14 }}>{error}</div>}
      <section className="section">
        <div className="search-wrap">
          <span className="search-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
          <input className="search-input" placeholder="Search by Job ID, customer, or mobile" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <div>
            <label className="f-label">From date (default: last 30 days)</label>
            <DateInput value={from} onChange={setFrom} />
          </div>
          <div>
            <label className="f-label">To date</label>
            <DateInput value={to} onChange={setTo} />
          </div>
          <DateFilterActions
            hasDates={!!(from || to)}
            onClear={() => { setFrom(""); setTo(""); }}
            onDownload={exportExcel}
            canDownload={filtered.length > 0}
          />
          <div className="full">
            <label className="f-label">System (designer)</label>
            <select value={system} onChange={(e) => setSystem(e.target.value)}>
              {DESIGNERS.map((d) => <option key={d || "all"} value={d}>{d === "" ? "All systems" : d}</option>)}
            </select>
          </div>
        </div>
        <div className="chip-row">
          {CHIPS.map(({ key }) => (
            <button key={key} className={`chip ${filter === key ? "active" : ""}`} onClick={() => setFilter(key)}>
              {key} ({counts[key] ?? 0})
            </button>
          ))}
        </div>
        {!jobs && <div className="spinner" />}
        {jobs && filtered.length === 0 && <div className="empty">No jobs match these filters.</div>}
        {pageRows.map((j) => {
          const overdue = j.delivery_date && String(j.delivery_date).slice(0, 10) < todayStr() && active(j);
          const dueToday = j.delivery_date && String(j.delivery_date).slice(0, 10) === todayStr() && active(j);
          const canComplete = j.order_status === "Delivered" && !j.production_complete;
          return (
            <Link href={`/jobs/${j.job_id}`} className="list-row" key={j.job_id}>
              <div className="row-top">
                <span className="job-id">{j.job_id}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  {j.priority === "Urgent" && <span className="pill pill-urgent">Urgent</span>}
                  {j.design_status === "Hold" && <span className="pill pill-red">On Hold</span>}
                  <span className={`pill ${stagePill(j.order_status)}`}><span className="dot" />{j.order_status}</span>
                </span>
              </div>
              <div className="row-title">{j.customer_name}</div>
              <div className="row-sub">{[j.product_category, j.size_material, j.quantity && `Qty ${j.quantity}`, j.work_type].filter(Boolean).join(" · ")}</div>
              <div className="order-foot">
                <span style={overdue ? { color: "var(--red)", fontWeight: 700 } : dueToday ? { color: "var(--ink)", fontWeight: 700 } : {}}>
                  Due {j.delivery_date ? String(j.delivery_date).slice(0, 10) : "—"}{overdue ? " · overdue" : dueToday ? " · today" : ""}
                </span>
                <span>{(j.payment_status || "").toLowerCase() === "yes" ? "Paid" : "Payment pending"}{(j.payment_status || "").toLowerCase() !== "yes" && j.total_amount != null && j.total_amount !== "" ? ` · Balance ₹${balanceOf(j.total_amount, j.bill_type, j.advance_paid).toLocaleString("en-IN")}` : ""}</span>
              </div>
              {j.updated_at && <div className="row-sub" style={{ marginTop: 4 }}>Last updated {formatStamp(j.updated_at)}</div>}
              <div className="btn-row" style={{ marginTop: 8 }}>
                {j.order_status === "Ready" && /^\d{10}$/.test(String(j.mobile || "")) && (
                  <span
                    className="btn-ghost"
                    style={{ display: "inline-block", background: "#e7f8ee", borderColor: "#1f9d55", color: "#146c3a", fontWeight: 700 }}
                    role="button"
                    onClick={(e) => {
                      e.preventDefault();
                      window.open(`https://wa.me/91${j.mobile}?text=${encodeURIComponent(`Hi ${j.customer_name}, your order ${j.job_id} (${j.product_category}) is READY at NPC New Print Creations. Your product is ready - you can collect it after 30 mins. Thank you!`)}`, "_blank");
                    }}
                  >WhatsApp: order ready</span>
                )}
                {canComplete && (
                  <span
                    className="btn-ghost edit-only"
                    role="button"
                    style={{ display: "inline-block", borderColor: "var(--ink)", fontWeight: 700, opacity: busyId === j.job_id ? 0.5 : 1 }}
                    onClick={(e) => busyId ? e.preventDefault() : markComplete(e, j)}
                  >✓ Complete</span>
                )}
              </div>
              {j.order_status === "Delivered" && (
                <span className={`pill ${j.review_done ? "pill-key" : "pill-yellow"}`} style={{ marginTop: 8 }}>{j.review_done ? "Review done ✓" : "Review pending"}</span>
              )}
            </Link>
          );
        })}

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
      <Link href="/jobs/new" className="fab">+ New job card</Link>
    </Shell>
  );
}
