// Copies the screenshot reader (Tesseract) and PDF reader (pdf.js) from node_modules into
// public/ocr, so they are served by this app and payment screenshots never leave it.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/ocr";
mkdirSync(out, { recursive: true });
const core = "node_modules/tesseract.js-core";
for (const [from, to] of [
  ["node_modules/tesseract.js/dist/tesseract.min.js", "tesseract.min.js"],
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  [`${core}/tesseract-core-lstm.wasm.js`, "tesseract-core-lstm.wasm.js"],
  [`${core}/tesseract-core-simd-lstm.wasm.js`, "tesseract-core-simd-lstm.wasm.js"],
  [`${core}/tesseract-core-relaxedsimd-lstm.wasm.js`, "tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
  ["node_modules/pdfjs-dist/legacy/build/pdf.min.mjs", "pdf.min.mjs"],
  ["node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
]) copyFileSync(from, `${out}/${to}`);
console.log("OCR files ready in", out);
