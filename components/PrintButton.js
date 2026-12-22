"use client";

export default function PrintButton() {
  return (
    <p className="no-print" style={{ textAlign: "center", marginTop: 16 }}>
      <button className="btn-ghost" onClick={() => window.print()}>Print / Save as PDF</button>
    </p>
  );
}
