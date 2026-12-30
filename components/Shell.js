"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasPreviousPage, recordPage } from "@/lib/nav";
import { BRANCHES, branchName, canSeeAllBranches } from "@/lib/branches";

const ICONS = {
  dashboard: <path d="M3 12 12 3l9 9M5 10v10h5v-6h4v6h5V10" />,
  enquiries: <path d="M21 11a8 8 0 1 0-3.3 6.5L21 19l-1-3.4A7.9 7.9 0 0 0 21 11ZM8 10h8M8 13h5" />,
  jobs: <path d="M4 7h16v13H4zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 12h16" />,
  customers: <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  inventory: <path d="M21 8v8a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8ZM3.3 7 12 12l8.7-5M12 22V12" />,
  production: <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.5-2-3.5-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.5 2 1.5a7.4 7.4 0 0 0 0 2.4l-2 1.5 2 3.5 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.5-2-1.5c.06-.4.1-.8.1-1.2Z" />,
  reports: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  users: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0" />,
  logout: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  branch: <path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6" />,
};

const ROLE_LABEL = { owner: "Admin", manager: "Manager", staff: "Staff", production: "Production", viewer: "Read-only" };

function Icon({ name, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function tabsForRole(role) {
  if (role === "production") return [{ href: "/production", label: "Production", icon: "production" }];
  const base = [
    { href: "/enquiries", label: "Enquiries", icon: "enquiries" },
    { href: "/jobs", label: "Jobs", icon: "jobs" },
    { href: "/customers", label: "Customers", icon: "customers" },
    { href: "/production", label: "Production", icon: "production" },
  ];
  if (["owner", "manager", "viewer"].includes(role)) {
    return [{ href: "/", label: "Dashboard", icon: "dashboard" }, ...base, { href: "/inventory", label: "Inventory", icon: "inventory" }];
  }
  return base;
}

function readCookie(name) {
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}

const initials = (u) => String(u || "?").replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "?";

export default function Shell({ title, children, back }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState({ role: "staff", user: "", branch: "b1" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const acctRef = useRef(null);

  useEffect(() => {
    setMe({ role: readCookie("npc_role") || "staff", user: readCookie("npc_user"), branch: readCookie("npc_branch") || "b1" });
  }, []);

  useEffect(() => { recordPage(pathname); }, [pathname]);

  // Back goes to wherever this page was opened from; "back" is the fallback for a direct link.
  function goBack(e) {
    if (!hasPreviousPage(pathname)) return;
    e.preventDefault();
    router.back();
  }

  // Read-only accounts: flag the page so CSS hides/locks every edit control
  // (the server independently rejects all writes for this role).
  useEffect(() => {
    if (me.role !== "viewer") return;
    document.body.dataset.role = "viewer";
    return () => { delete document.body.dataset.role; };
  }, [me.role]);

  useEffect(() => {
    if (!acctOpen) return;
    const close = (e) => { if (acctRef.current && !acctRef.current.contains(e.target)) setAcctOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [acctOpen]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  async function switchBranch(id) {
    if (id === me.branch || switching) return;
    setSwitching(true);
    const res = await fetch("/api/auth/branch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ branch: id }) });
    if (res.ok) window.location.href = pathname.startsWith("/jobs/") || pathname.startsWith("/enquiries/") ? "/" : pathname;
    else setSwitching(false);
  }

  const tabs = tabsForRole(me.role);
  const isActive = (href) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const multiBranch = canSeeAllBranches(me.role);
  const showMenu = me.role !== "production";
  const roleLabel = ROLE_LABEL[me.role] || me.role;

  const branchControl = multiBranch ? (
    <div className="branch-switch" role="group" aria-label="Branch">
      {BRANCHES.map((b) => (
        <button key={b.id} type="button" className={`branch-seg ${b.id === me.branch ? "on" : ""} br-${b.id}`}
          onClick={() => switchBranch(b.id)} disabled={switching} aria-pressed={b.id === me.branch}>
          {b.name}
        </button>
      ))}
    </div>
  ) : (
    <span className={`branch-badge br-${me.branch}`}><Icon name="branch" size={14} />{branchName(me.branch)}</span>
  );

  const userChip = (
    <div className="acct" ref={acctRef}>
      <button type="button" className="acct-btn" onClick={() => setAcctOpen((v) => !v)} aria-expanded={acctOpen} aria-label="Account">
        <span className="avatar">{initials(me.user)}</span>
        <span className="acct-text">
          <span className="acct-name">{me.user || "Signed in"}</span>
          <span className="acct-role">{roleLabel} · {branchName(me.branch)}</span>
        </span>
        <Icon name="chevron" size={16} />
      </button>
      {acctOpen && (
        <div className="acct-menu">
          <div className="acct-menu-head">
            <span className="avatar lg">{initials(me.user)}</span>
            <div>
              <div className="acct-name">{me.user}</div>
              <div className="acct-role">{roleLabel} · {branchName(me.branch)}</div>
            </div>
          </div>
          {me.role === "owner" && <Link href="/users" className="acct-item" onClick={() => setAcctOpen(false)}><Icon name="users" size={18} />User accounts</Link>}
          <button type="button" className="acct-item danger" onClick={logout}><Icon name="logout" size={18} />Sign out</button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="sidenav" aria-label="Main navigation">
        <Link href={tabs[0].href} className="sidenav-brand">
          <img src="/logo.png" alt="NPC — New Print Creations" className="brand-logo" />
          <span className="brand-name">Workhub</span>
        </Link>
        <div className="sidenav-branch">
          <div className="eyebrow">Branch</div>
          {multiBranch ? (
            <div className="branch-list">
              {BRANCHES.map((b) => (
                <button key={b.id} type="button" className={`branch-item br-${b.id} ${b.id === me.branch ? "on" : ""}`} onClick={() => switchBranch(b.id)} disabled={switching}>
                  <span className="branch-dot" />{b.name}
                </button>
              ))}
            </div>
          ) : (
            <div className={`branch-item br-${me.branch} on static`}><span className="branch-dot" />{branchName(me.branch)}</div>
          )}
        </div>
        <nav className="sidenav-nav">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} className={`side-link ${isActive(t.href) ? "active" : ""}`}>
              <Icon name={t.icon} />{t.label}
            </Link>
          ))}
          {["owner", "manager", "viewer"].includes(me.role) && (
            <Link href="/?reports=1" className="side-link"><Icon name="reports" />Reports</Link>
          )}
          {me.role === "owner" && (
            <Link href="/users" className={`side-link ${isActive("/users") ? "active" : ""}`}><Icon name="users" />User accounts</Link>
          )}
        </nav>
        <div className="sidenav-foot">
          <span className="avatar">{initials(me.user)}</span>
          <div className="sidenav-who">
            <div className="acct-name">{me.user || "Signed in"}</div>
            <div className="acct-role">{roleLabel}</div>
          </div>
          <button type="button" className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="logout" size={18} /></button>
        </div>
      </aside>

      <header className="topbar">
        <div className="cmyk-strip" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="topbar-inner">
          <div className="tb-left">
            {back ? (
              <Link href={back} className="icon-btn" aria-label="Back" onClick={goBack}><Icon name="back" /></Link>
            ) : showMenu ? (
              <button type="button" className="icon-btn mobile-only" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
            ) : null}
            <div className="tb-title">
              <img src="/logo.png" alt="NPC" className="brand-logo mobile-only" />
              <span className="page-title">{title || (tabs.find((t) => isActive(t.href)) || {}).label || "Workhub"}</span>
            </div>
          </div>
          <div className="tb-right">
            <div className="desktop-only">{branchControl}</div>
            {userChip}
          </div>
        </div>
        <div className="mobile-only branch-strip">{branchControl}</div>
      </header>

      {menuOpen && (
        <div className="drawer-scrim" onClick={() => setMenuOpen(false)}>
          <nav className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu">
            <div className="drawer-head">
              <span className="avatar lg">{initials(me.user)}</span>
              <div style={{ flex: 1 }}>
                <div className="acct-name">{me.user || "Signed in"}</div>
                <div className="acct-role">{roleLabel} · {branchName(me.branch)}</div>
              </div>
              <button type="button" className="icon-btn" aria-label="Close menu" onClick={() => setMenuOpen(false)}>✕</button>
            </div>

            {!["viewer"].includes(me.role) && (
              <MenuGroup title="Quick actions">
                <MenuItem href="/jobs/new" onGo={() => setMenuOpen(false)}>+ New job card</MenuItem>
                <MenuItem href="/enquiries" onGo={() => setMenuOpen(false)}>+ New enquiry</MenuItem>
              </MenuGroup>
            )}
            <MenuGroup title="Sections">
              {tabs.map((t) => (
                <MenuItem key={t.href} href={t.href} onGo={() => setMenuOpen(false)} active={isActive(t.href)} icon={t.icon}>{t.label}</MenuItem>
              ))}
            </MenuGroup>
            {["owner", "manager", "viewer"].includes(me.role) && (
              <MenuGroup title="Reports">
                <MenuItem href="/?reports=1" onGo={() => setMenuOpen(false)} icon="reports">Jobs report (filters + Excel)</MenuItem>
                <MenuItem href="/customers" onGo={() => setMenuOpen(false)} icon="customers">Customer report</MenuItem>
              </MenuGroup>
            )}
            {me.role === "owner" && (
              <MenuGroup title="Admin">
                <MenuItem href="/users" onGo={() => setMenuOpen(false)} icon="users">User accounts</MenuItem>
              </MenuGroup>
            )}
            <MenuGroup title="Account">
              <button type="button" className="menu-item danger" onClick={() => { setMenuOpen(false); logout(); }}>
                <Icon name="logout" size={18} />Sign out
              </button>
            </MenuGroup>
          </nav>
        </div>
      )}

      <main className="shell" data-lock={me.role === "viewer" && /^\/(jobs|enquiries)\/[^/]+$/.test(pathname) ? "1" : undefined}>
        {children}
      </main>

      <nav className="tabbar" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }} aria-label="Sections">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={`tab ${isActive(t.href) ? "active" : ""}`}>
            <span className="tab-ico"><Icon name={t.icon} size={21} /></span>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

function MenuGroup({ title, children }) {
  return (
    <div className="menu-group">
      <div className="eyebrow">{title}</div>
      {children}
    </div>
  );
}

function MenuItem({ href, children, onGo, active, icon }) {
  return (
    <Link href={href} onClick={onGo} className={`menu-item ${active ? "active" : ""}`}>
      {icon && <Icon name={icon} size={18} />}{children}
    </Link>
  );
}
