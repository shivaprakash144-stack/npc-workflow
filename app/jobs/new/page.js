"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Shell from "@/components/Shell";
import { Field, Select, Text, MultiSelect } from "@/components/Field";
import ProductCategoryType from "@/components/ProductCategoryType";
import DateInput from "@/components/DateInput";
import InventoryPicker from "@/components/InventoryPicker";
import PaymentFields from "@/components/PaymentFields";
import { uploadProof } from "@/lib/readProof";
import { PRIORITY, WORK_TYPES, DESIGNERS, YES_NO } from "@/lib/options";

function NewJobForm() {
  const router = useRouter();
  const params = useSearchParams();
  const enquiryId = params.get("enquiry") || "";
  const preName = params.get("name") || "";
  const preMobile = (params.get("mobile") || "").replace(/\D/g, "").slice(0, 10);
  const [form, setForm] = useState({
    enquiry_id: enquiryId, customer_name: preName, mobile: preMobile,
    product_category: "", product_type: "", size_material: "", work_type: "", quantity: "",
    proof_file: null, bill_type: "Non-GST", total_amount: "", discount: "", advance_paid: "", payment_mode: "", payment_ref: "", payment_note: "", delivery_date: "", priority: "Normal",
    designer_name: "", design_required: "No", notes: "", inv_item_id: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Converting from an enquiry: carry over customer, products, quantity,
  // system (designer), priority, and design required.
  useEffect(() => {
    if (!enquiryId) return;
    fetch("/api/enquiries", { cache: "no-store" })
      .then((r) => (r.status === 401 ? router.replace("/login") : r.json()))
      .then((d) => {
        const e = (d?.enquiries || []).find((x) => x.enquiry_id === enquiryId);
        if (e) setForm((f) => ({
          ...f,
          customer_name: e.customer_name || "",
          mobile: e.mobile || "",
          product_category: e.product_category || "",
          product_type: e.product_type || "",
          size_material: e.size_material || "",
          quantity: e.quantity || "",
          designer_name: e.designer_name || "",
          priority: e.priority || "Normal",
          design_required: e.design_required || "No",
        }));
      })
      .catch(() => {});
  }, [enquiryId, router]);

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  function validate() {
    if (!form.customer_name.trim()) return "Customer name is required";
    if (!/^\d{10}$/.test(form.mobile.trim())) return "Mobile number must be exactly 10 digits";
    if (!form.product_category) return "Product category is required";
    if (!form.quantity.trim()) return "Quantity is required";
    if (!form.delivery_date) return "Delivery date is required";
    if (form.proof_file && !(Number(form.advance_paid) > 0)) return "Enter the advance paid for the uploaded payment screenshot, or clear the file";
    return null;
  }

  async function create() {
    const bad = validate();
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    const { proof_file, ...job } = form;
    try {
      // The screenshot is stored first, then linked to the advance payment.
      if (proof_file && Number(form.advance_paid) > 0) job.proof_id = await uploadProof(proof_file);
    } catch (e) {
      setBusy(false);
      return setError(e.message);
    }
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not create the job");
    router.replace(`/jobs/${data.job_id}`);
  }

  return (
    <Shell title="New job card" back="/jobs">
      <section className="section-card" style={{ marginTop: 16 }}>
        <div className="section-title"><span className="sec-dot" style={{ background: "var(--ink)" }} />Job card {enquiryId && <span className="pill pill-cyan">from {enquiryId}</span>}</div>
        <div className="form-grid">
          <Field label="Customer name *" full><Text value={form.customer_name} onChange={(v) => set("customer_name", v)} placeholder="Ramesh Kumar" /></Field>
          <Field label="Mobile (10 digits) *"><Text value={form.mobile} onChange={(v) => set("mobile", v.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" placeholder="9840012345" /></Field>
          <Field label="Quantity *"><Text value={form.quantity} onChange={(v) => set("quantity", v)} inputMode="numeric" /></Field>
          <Field label="Size"><Text value={form.size_material} onChange={(v) => set("size_material", v)} placeholder="10x6 ft flex" /></Field>
          <div className="full">
            <ProductCategoryType
              categoryValue={form.product_category}
              typeValue={form.product_type}
              onChange={(c, t) => setForm((f) => ({ ...f, product_category: c, product_type: t }))}
            />
          </div>
          <InventoryPicker itemId={form.inv_item_id} onChange={(id) => set("inv_item_id", id)} qty={form.quantity} />
          <Field label="Work type (select one or more)" full><MultiSelect value={form.work_type} onChange={(v) => set("work_type", v)} options={WORK_TYPES} placeholder="Tap to select work types" /></Field>
          <Field label="Design required"><Select value={form.design_required} onChange={(v) => set("design_required", v)} options={YES_NO} /></Field>
          <Field label="System (designer)"><Select value={form.designer_name} onChange={(v) => set("designer_name", v)} options={DESIGNERS} /></Field>
          <div className="full section-title" style={{ marginTop: 6 }}><span className="sec-dot" style={{ background: "var(--key)" }} />Payment</div>
          <PaymentFields data={form} set={set} />
          <Field label="Delivery date *"><DateInput value={form.delivery_date} onChange={(v) => set("delivery_date", v)} /></Field>
          <Field label="Priority"><Select value={form.priority} onChange={(v) => set("priority", v)} options={PRIORITY} /></Field>
          <Field label="Notes" full><textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Matte lamination, LED backlit…" /></Field>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn-primary" onClick={create} disabled={busy}>{busy ? "Creating…" : "Create job card"}</button>
      </section>
    </Shell>
  );
}

export default function NewJobPage() {
  return (
    <Suspense fallback={<div className="spinner" />}>
      <NewJobForm />
    </Suspense>
  );
}
