// Browser-side Excel export (uses the xlsx package that is already installed).
// rows: array of plain objects — the keys become the column headings.
// more: extra sheets, [{ name, rows }].
export async function downloadRowsAsExcel(rows, sheetName, baseName, more = []) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const s of [{ name: sheetName, rows }, ...more]) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s.rows), s.name);
  }
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
