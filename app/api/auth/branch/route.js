// Owner / read-only viewer: switch the branch being viewed without signing in again.
import { NextResponse } from "next/server";
import { requireSession, createSessionToken, setSessionCookie, setUiCookies } from "@/lib/auth";
import { BRANCH_IDS, canSeeAllBranches } from "@/lib/branches";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canSeeAllBranches(s.role)) return NextResponse.json({ error: "Your login works in one branch only" }, { status: 403 });
  const { branch } = await req.json().catch(() => ({}));
  if (!BRANCH_IDS.includes(branch)) return NextResponse.json({ error: "Unknown branch" }, { status: 400 });
  const token = await createSessionToken(s.user, s.role, s.jti, branch);
  const res = NextResponse.json({ ok: true, branch });
  setSessionCookie(res, token);
  setUiCookies(res, { user: s.user, role: s.role, branch });
  return res;
}
