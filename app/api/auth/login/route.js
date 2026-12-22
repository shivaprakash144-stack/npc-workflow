import { NextResponse } from "next/server";
import { checkCredentials, createSessionToken, setSessionCookie, setUiCookies } from "@/lib/auth";
import { sql, ensureSchema } from "@/lib/db";
import { BRANCH_IDS, branchName, canSeeAllBranches } from "@/lib/branches";
import { randomUUID } from "crypto";

export const dynamic = "force-dynamic";
const attempts = new Map();

export async function POST(req) {
  try {
    const { username, password, branch } = await req.json();
    const key = String(username || "").toLowerCase();
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (recent.length >= 8) {
      return NextResponse.json({ error: "Too many attempts. Try again in a few minutes" }, { status: 429 });
    }
    const found = await checkCredentials(username, password);
    if (!found) {
      recent.push(now);
      attempts.set(key, recent);
      return NextResponse.json({ error: "Wrong username or password" }, { status: 401 });
    }
    // Owner / read-only viewer may open any branch; everyone else only their own.
    const wanted = BRANCH_IDS.includes(branch) ? branch : found.branch;
    if (!canSeeAllBranches(found.role) && wanted !== found.branch) {
      return NextResponse.json({ error: `This login belongs to ${branchName(found.branch)}. Choose ${branchName(found.branch)} on the first screen.` }, { status: 403 });
    }
    const active = canSeeAllBranches(found.role) ? wanted : found.branch;

    // One active login per user: registering this device signs out any other device
    const jti = randomUUID();
    try {
      await ensureSchema();
      const q = sql();
      await q`INSERT INTO sessions (username, token_id, created_at) VALUES (${found.user}, ${jti}, now())
        ON CONFLICT (username) DO UPDATE SET token_id=${jti}, created_at=now()`;
    } catch {}
    const token = await createSessionToken(found.user, found.role, jti, active);
    const res = NextResponse.json({ ok: true, user: found.user, role: found.role, branch: active });
    setSessionCookie(res, token);
    setUiCookies(res, { user: found.user, role: found.role, branch: active });
    return res;
  } catch {
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
