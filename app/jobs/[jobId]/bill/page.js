"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import BillDocument from "@/components/BillDocument";
import { billTitle } from "@/lib/payment";

export default function BillPage() {
  const { jobId } = useParams();
  const router = useRouter();
  const [job, setJob] = useState(undefined);
  const [payments, setPayments] = useState([]);
  const [business, setBusiness] = useState({});
  const [gstin, setGstin] = useState("");

  useEffect(() => {
    const load = async () => {
      const [jr, pr] = await Promise.all([
        fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" }),
        fetch(`/api/jobs/${encodeURIComponent(jobId)}/payments`, { cache: "no-store" }),
      ]);
      if (jr.status === 401) return router.replace("/login");
      if (!jr.ok) return setJob(null);
      setJob((await jr.json()).job);
      if (pr.ok) { const d = await pr.json(); setPayments(d.payments || []); setBusiness(d.business || {}); }
    };
    load();
    // Left open in a tab: pick up new payments and bill changes when looked at again
    const f = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [jobId, router]);

  return (
    <Shell title={job ? billTitle(job.bill_type) : "Bill"} back={`/jobs/${encodeURIComponent(jobId)}`}>
      {job === undefined && <div className="spinner" />}
      {job === null && <p className="muted">Job not found.</p>}
      {job && (
        <>
          <div className="no-print" style={{ margin: "14px auto", maxWidth: 760, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            {job.bill_type === "GST" && (
              <input className="text-input" style={{ flex: 1, minWidth: 200 }} placeholder="Customer GSTIN (optional, printed on invoice)"
                value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase().slice(0, 15))} />
            )}
            <button className="btn-ghost" onClick={() => window.print()}>Print / Save as PDF</button>
          </div>
          <BillDocument kind="bill" job={job} payments={payments} business={business} customerGstin={gstin} />
        </>
      )}
    </Shell>
  );
}
