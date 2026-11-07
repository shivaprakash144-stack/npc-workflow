"use client";

// Date field that opens the calendar when you tap/click anywhere in the box,
// not only on the little calendar icon. Falls back to the browser's normal
// behaviour where showPicker() isn't supported.
export default function DateInput({ value, onChange, ...rest }) {
  return (
    <input
      className="text-input"
      type="date"
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      onClick={(e) => {
        try { e.currentTarget.showPicker?.(); } catch {}
      }}
      {...rest}
    />
  );
}
