// Browser only: turns a payment screenshot / PDF into text (one entry per reading), on the user's own device.
// The reader files are served from /ocr (see scripts/copy-ocr.mjs) and load on first use.
const OCR = "/ocr";
export const MAX_FILE = 4 * 1024 * 1024;

let tesseract;
function loadTesseract() {
  tesseract ||= new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const s = document.createElement("script");
    s.src = `${OCR}/tesseract.min.js`;
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => { tesseract = null; reject(new Error("Reader could not load")); };
    document.head.appendChild(s);
  });
  return tesseract;
}

function canvasOf(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.round(w); c.height = Math.round(h);
  return c;
}

// Greyscale, and flip dark-mode screenshots to dark text on white: reads far better.
function prepare(src, width) {
  const k = Math.min(3, width / src.width);
  const c = canvasOf(src.width * k, src.height * k);
  const x = c.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, c.width, c.height);
  const img = x.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    d[i] = d[i + 1] = d[i + 2] = g;
    sum += g;
  }
  if (sum / (d.length / 4) < 110) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  x.putImageData(img, 0, 0);
  return c;
}

async function ocr(canvas) {
  const T = await loadTesseract();
  const worker = await T.createWorker("eng", 1, { workerPath: `${OCR}/worker.min.js`, corePath: OCR, langPath: OCR, workerBlobURL: false });
  try {
    const texts = [];
    for (const width of [1080, 1600]) texts.push((await worker.recognize(prepare(canvas, width))).data.text);
    return texts;
  } finally {
    await worker.terminate();
  }
}

async function pdfText(file) {
  const pdfjs = await import(/* webpackIgnore: true */ `${OCR}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${OCR}/pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  try {
    let text = "";
    for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
      const items = (await (await doc.getPage(n)).getTextContent()).items;
      // Rebuild lines from positions so a label stays next to its value.
      let y = null;
      for (const it of items) {
        const yy = it.transform[5];
        text += (y !== null && Math.abs(yy - y) > 3 ? "\n" : " ") + it.str;
        y = yy;
      }
      text += "\n";
    }
    if (text.replace(/\s/g, "").length >= 30) return [text];
    // Scanned PDF: draw the first page and read it like a photo.
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 2 });
    const c = canvasOf(viewport.width, viewport.height);
    await page.render({ canvasContext: c.getContext("2d"), viewport }).promise;
    return await ocr(c);
  } finally {
    doc.destroy();
  }
}

export const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");

// Shrinks a photo / screenshot to a clear JPEG so it uploads fast and storage stays small.
export async function openProof(file) {
  if (isPdf(file)) {
    if (file.size > MAX_FILE) throw new Error("PDF must be under 4 MB");
    return { upload: file, read: () => pdfText(file) };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
    if (!blob) throw new Error("bad image");
    return { upload: new File([blob], "payment.jpg", { type: "image/jpeg" }), read: () => ocr(c) };
  } catch {
    throw new Error("This file could not be opened. Upload a JPEG, PNG or PDF");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadProof(file) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/payment-proofs", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not save the screenshot");
  return data.id;
}
