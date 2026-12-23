"use client";

import { useEffect, useRef, useState } from "react";
import { agreeRefs } from "@/lib/readTxn";
import { openProof, isPdf } from "@/lib/readProof";

// Upload a payment screenshot (JPEG / PNG) or PDF. The transaction / cheque number is read
// from it and filled in; the file itself is kept with the payment.
// onFile(file | null) hands over the file to save, onRef(number) fills the number box.
export default function ProofUpload({ mode, value, onFile, onRef }) {
  const [preview, setPreview] = useState("");
  const [state, setState] = useState("idle"); // idle | reading | done | none | error
  const [refs, setRefs] = useState([]);
  const [message, setMessage] = useState("");
  const [texts, setTexts] = useState(null);
  const [sure, setSure] = useState(true);
  const run = useRef(0);
  const input = useRef(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => { run.current++; }, []);

  function fill(t, m) {
    const { refs: list, sure: ok } = agreeRefs(t, m);
    setRefs(list); setSure(ok);
    setState(list.length ? "done" : "none");
    if (list.length) onRef(list[0]);
  }

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const id = ++run.current;
    setRefs([]); setTexts(null); setMessage(""); setState("reading");
    let opened;
    try {
      opened = await openProof(file);
    } catch (err) {
      if (id !== run.current) return;
      setState("error"); setMessage(err.message); setPreview(""); onFile(null);
      return;
    }
    if (id !== run.current) return;
    setPreview(isPdf(file) ? "" : URL.createObjectURL(opened.upload));
    onFile(opened.upload);
    try {
      const t = await opened.read();
      if (id !== run.current) return;
      setTexts(t);
      fill(t, mode === "Cheque" ? "Cheque" : "Online");
    } catch {
      if (id === run.current) setState("none");
    }
  }

  // Mode switched to / from Cheque after reading: look again in the same text.
  const kind = mode === "Cheque" ? "Cheque" : "Online";
  const lastKind = useRef(kind);
  useEffect(() => {
    if (lastKind.current !== kind && texts) fill(texts, kind);
    lastKind.current = kind;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, texts]);

  function clear() {
    run.current++;
    setPreview(""); setState("idle"); setRefs([]); setTexts(null); setMessage("");
    onFile(null);
  }

  const has = state !== "idle" && state !== "error";
  const what = kind === "Cheque" ? "Cheque number" : "Transaction number";
  return (
    <div className="proof-box edit-only">
      <input ref={input} type="file" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf" onChange={pick} hidden />
      <div className="proof-row">
        {has && (preview ? <img src={preview} alt="Payment screenshot" className="proof-thumb" /> : <span className="pill pill-gray">PDF</span>)}
        <button type="button" className="btn-ghost" style={{ flex: 1 }} onClick={() => input.current?.click()}>
          {has ? "Change file" : "Upload payment screenshot (JPEG / PDF)"}
        </button>
        {has && <button type="button" className="btn-ghost" onClick={clear}>Clear</button>}
      </div>
      <div className="proof-msg" role="status">
        {state === "idle" && "The transaction number is read automatically and the file is saved with the payment."}
        {state === "reading" && "Reading the number… (the first time can take a little longer)"}
        {state === "done" && <><b>{what} filled in: {refs.includes(value) ? value : refs[0]}</b> — {sure ? "please check it against the screenshot." : <span style={{ color: "var(--red)", fontWeight: 700 }}>the image is not clear, check every digit.</span>}</>}
        {state === "none" && `${what} could not be read. Type it in below — the file will still be saved.`}
        {state === "error" && <span style={{ color: "var(--red)" }}>{message}</span>}
      </div>
      {refs.length > 1 && (
        <div className="proof-row" style={{ flexWrap: "wrap" }}>
          <span className="proof-msg" style={{ margin: 0 }}>Numbers found:</span>
          {refs.map((r) => (
            <button key={r} type="button" className={`pill ${r === value ? "pill-key" : "pill-gray"}`} onClick={() => onRef(r)}>{r}</button>
          ))}
        </div>
      )}
    </div>
  );
}
