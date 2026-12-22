import { NextResponse } from "next/server";
import { jwtVerify } from "jose";

const secret = () =>
  new TextEncoder().encode(process.env.SESSION_SECRET || "dev-secret-change-me");

function homeFor(role) {
  if (role === "viewer") return "/";
  if (role === "production") return "/production";
  if (role === "staff") return "/jobs";
  return "/";
}

export async function middleware(req) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get("npc_session")?.value;
  let session = null;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, secret());
      session = payload;
    } catch {}
  }

  // Read-only role: block every write on the server, whatever the UI does.
  if (pathname.startsWith("/api/")) {
    if (
      session?.role === "viewer" &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      pathname !== "/api/auth/logout" &&
      pathname !== "/api/auth/branch"
    ) {
      return NextResponse.json({ error: "Read-only account: changes are not allowed" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (pathname === "/login") {
    return session
      ? NextResponse.redirect(new URL(homeFor(session.role), req.url))
      : NextResponse.next();
  }
  if (!session) return NextResponse.redirect(new URL("/login", req.url));

  const role = session.role || "staff";
  // Production team can only open the Production section
  if (role === "production" && !pathname.startsWith("/production")) {
    return NextResponse.redirect(new URL("/production", req.url));
  }
  // Read-only users cannot open create screens
  if (role === "viewer" && pathname === "/jobs/new") {
    return NextResponse.redirect(new URL("/jobs", req.url));
  }
  // Dashboard is owner/manager/viewer only
  if (pathname === "/" && !["owner", "manager", "viewer"].includes(role)) {
    return NextResponse.redirect(new URL(homeFor(role), req.url));
  }
  // Inventory is owner (admin) and manager only
  if (pathname.startsWith("/inventory") && !["owner", "manager", "viewer"].includes(role)) {
    return NextResponse.redirect(new URL(homeFor(role), req.url));
  }
  // User accounts is owner only
  if (pathname === "/users" && role !== "owner") {
    return NextResponse.redirect(new URL(homeFor(role), req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/", "/users", "/jobs/:path*", "/enquiries/:path*", "/customers", "/production", "/inventory/:path*", "/login"],
};
