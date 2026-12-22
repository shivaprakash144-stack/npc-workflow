import { NextResponse } from "next/server";
import { SESSION_COOKIE, ROLE_COOKIE, USER_COOKIE, BRANCH_COOKIE } from "@/lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  for (const c of [SESSION_COOKIE, ROLE_COOKIE, USER_COOKIE, BRANCH_COOKIE]) res.cookies.set(c, "", { path: "/", maxAge: 0 });
  return res;
}
