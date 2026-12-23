// Saves a payment screenshot (JPEG / PNG) or PDF and returns its id.
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { sql, ensureSchema } from "@/lib/db";
import { MAX_PROOF_BYTES, saveProof, sniffType } from "@/lib/proofs";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (["production", "viewer"].includes(s.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    const file = (await req.formData()).get("file");
    if (!file || typeof file === "string") return NextResponse.json({ error: "No file received" }, { status: 400 });
    if (file.size > MAX_PROOF_BYTES) return NextResponse.json({ error: "File must be under 4 MB" }, { status: 400 });
    const buf = Buffer.from(await file.arrayBuffer());
    const type = sniffType(buf);
    if (!type) return NextResponse.json({ error: "Upload a JPEG, PNG or PDF file" }, { status: 400 });
    await ensureSchema();
    return NextResponse.json({ ok: true, id: await saveProof(sql(), { buf, type, branch: sessionBranch(s), user: s.user }) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
