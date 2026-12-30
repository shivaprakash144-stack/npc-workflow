import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { scryptSync, randomBytes, timingSafeEqual } from "crypto";
import { normBranch } from "./branches";

export const SESSION_COOKIE = "npc_session";
export const ROLE_COOKIE = "npc_role";
export const USER_COOKIE = "npc_user";
export const BRANCH_COOKIE = "npc_branch";
export const ROLES = ["owner", "manager", "staff", "production", "viewer"];

const secret = () =>
  new TextEncoder().encode(process.env.SESSION_SECRET || "dev-secret-change-me");

// ---- Password hashing (Node's built-in scrypt; no extra dependency) ----
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const test = scryptSync(String(password), salt, 64).toString("hex");
  const a = Buffer.from(test, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function normalizeRole(role) {
  let r = String(role || "").trim().toLowerCase();
  if (r === "admin") r = "owner"; // "admin" accepted as alias
  return ROLES.includes(r) ? r : "staff";
}

// STAFF_USERS=owner:Pass1:owner,manager:Pass2:manager,ravi:Pass3:staff,arun:Pass4:production
// This env var is now only a fallback / first-boot seed — accounts created or edited
// in the app itself (Menu → User accounts) live in the `users` DB table instead.
function checkEnvCredentials(username, password) {
  const raw = process.env.STAFF_USERS || "admin:admin123:owner";
  for (const entry of raw.split(",")) {
    const parts = entry.split(":");
    if (parts.length < 2) continue;
    const u = parts[0].trim().toLowerCase();
    const p = parts[1].trim();
    const role = normalizeRole(parts[2]);
    if (u === String(username || "").trim().toLowerCase() && p === String(password || "")) {
      return { user: u, role, branch: normBranch((parts[3] || "").trim().toLowerCase()) };
    }
  }
  return null;
}

// Checks the `users` table first (real source of truth once someone has logged in
// or an admin has set accounts up in-app); falls back to STAFF_USERS for any
// username not yet present in the DB, so nothing breaks right after deploy.
export async function checkCredentials(username, password) {
  const u = String(username || "").trim().toLowerCase();
  try {
    const { sql, ensureSchema } = await import("./db");
    await ensureSchema();
    const q = sql();
    const rows = await q`SELECT username, password_hash, role, branch FROM users WHERE username=${u} AND active=true`;
    if (rows.length) {
      const row = rows[0];
      if (verifyPassword(password, row.password_hash)) {
        return { user: row.username, role: normalizeRole(row.role), branch: normBranch(row.branch) };
      }
      return null; // username exists in DB but wrong password — don't fall through to env
    }
  } catch {
    // DB unreachable — fall back to env so login isn't fully blocked
  }
  return checkEnvCredentials(username, password);
}

export async function createSessionToken(user, role, jti, branch = "b1") {
  return new SignJWT({ user, role, jti, branch: normBranch(branch) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
}

export async function verifySessionToken(token) {
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload; // { user, role, jti, branch }
  } catch {
    return null;
  }
}

// Single active session per user: the newest login invalidates older devices.
export async function requireSession() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const payload = token ? await verifySessionToken(token) : null;
  if (!payload) return null;
  try {
    const { sql, ensureSchema } = await import("./db");
    await ensureSchema();
    const q = sql();
    if (["owner", "manager"].includes(payload.role)) {
      // Admins and managers may use several devices, but a changed role or branch, or a
      // deactivated account, takes effect at once.
      const u = await q`SELECT role, branch, active FROM users WHERE username=${payload.user}`;
      if (u.length && (!u[0].active || normalizeRole(u[0].role) !== payload.role)) return null;
      if (u.length && payload.role === "manager" && (u[0].branch || "b1") !== (payload.branch || "b1")) return null;
      return payload;
    }
    const rows = await q`SELECT token_id FROM sessions WHERE username=${payload.user}`;
    if (rows.length && rows[0].token_id !== payload.jti) return null; // logged in elsewhere, or revoked
  } catch {
    // If the DB is briefly unreachable, don't lock everyone out
  }
  return payload;
}

// Readable cookies for the UI only (who is signed in, which branch). The server
// always trusts the signed session token, never these.
export function setUiCookies(res, { user, role, branch }) {
  const opts = { httpOnly: false, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 };
  res.cookies.set(ROLE_COOKIE, role, opts);
  res.cookies.set(USER_COOKIE, user, opts);
  res.cookies.set(BRANCH_COOKIE, normBranch(branch), opts);
}

export function setSessionCookie(res, token) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
}
