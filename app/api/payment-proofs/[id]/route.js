// Shows a saved payment screenshot / PDF to signed-in users of the same branch.
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { sessionBranch } from "@/lib/branches";
import { sql, ensureSchema } from "@/lib/db";
import { loadProof } from "@/lib/proofs";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (s.role === "production") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    await ensureSchema();
    const p = await loadProof(sql(), params.id, sessionBranch(s));
    if (!p) return NextResponse.json({ error: "File not found" }, { status: 404 });
    return new NextResponse(p.body, {
      headers: { "Content-Type": p.type, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
