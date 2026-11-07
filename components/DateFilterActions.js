"use client";

// Row shown directly under the From / To date fields:
//  - "Download Excel" exports exactly what the current filters show
//  - "Clear dates" appears only once a From or To date has been picked
export default function DateFilterActions({ hasDates, onClear, onDownload, canDownload = true, busy = false }) {
  return (
    <div className="full" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {onDownload && (
        <button type="button" className="btn-ghost" style={{ fontWeight: 700 }} onClick={onDownload} disabled={!canDownload || busy}>
          {busy ? "Preparing…" : "⬇ Download Excel"}
        </button>
      )}
      {hasDates && (
        <button type="button" className="btn-ghost" onClick={onClear}>✕ Clear dates</button>
      )}
    </div>
  );
}
