// Payment screenshots / PDFs. Kept in Vercel Blob when it is configured, otherwise in the
// database. Either way they are only ever shown through /api/payment-proofs/<id>, which
// checks the login and the branch — the storage address is never sent to the browser.
import { randomBytes } from "crypto";

export const MAX_PROOF_BYTES = 4 * 1024 * 1024; // Vercel request limit is ~4.5 MB
const ID_RE = /^[a-f0-9]{24}$/;

// Trust the file's own first bytes, not the name or the type the browser claims.
export function sniffType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return "";
}

export async function saveProof(q, { buf, type, branch, user }) {
  const id = randomBytes(12).toString("hex");
  let blobUrl = "";
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { put } = await import("@vercel/blob");
      const ext = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" }[type];
      blobUrl = (await put(`npc/payments/${id}.${ext}`, buf, { access: "public", addRandomSuffix: true, contentType: type })).url;
    } catch {
      blobUrl = ""; // fall through to the database so the proof is never lost
    }
  }
  await q`INSERT INTO payment_proofs (id, branch, content_type, blob_url, data_b64, uploaded_by)
    VALUES (${id}, ${branch}, ${type}, ${blobUrl}, ${blobUrl ? "" : buf.toString("base64")}, ${user || ""})`;
  return id;
}

export async function loadProof(q, id, branch) {
  if (!ID_RE.test(String(id || ""))) return null;
  const r = await q`SELECT content_type, blob_url, data_b64 FROM payment_proofs WHERE id=${id} AND branch=${branch}`;
  if (!r.length) return null;
  if (!r[0].blob_url) return { type: r[0].content_type, body: Buffer.from(r[0].data_b64, "base64") };
  const res = await fetch(r[0].blob_url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not open the saved file");
  return { type: r[0].content_type, body: Buffer.from(await res.arrayBuffer()) };
}

// Only accept a proof that was uploaded in the same branch.
export async function ownProofId(q, id, branch) {
  if (!ID_RE.test(String(id || ""))) return "";
  const r = await q`SELECT id FROM payment_proofs WHERE id=${id} AND branch=${branch}`;
  return r.length ? r[0].id : "";
}
