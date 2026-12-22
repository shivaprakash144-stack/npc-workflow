"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BRANCHES, branchName } from "@/lib/branches";

const BRANCH_ICON = {
  b1: <path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6" />,
  b2: <path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6M14 9h2" />,
  ec: <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2M10 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />,
};
const BRANCH_NOTE = { b1: "Main store", b2: "Second store", ec: "Online orders" };

// Opening page: choose Branch 1 / Branch 2 / E-Commerce, then sign in.
export default function LoginPage() {
  const router = useRouter();
  const [branch, setBranch] = useState(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      const last = localStorage.getItem("npc_last_user");
      if (last) setUsername(last);
    } catch {}
  }, []);

  function pick(id) {
    setBranch(id);
    setError("");
  }

  async function login(e) {
    e?.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Enter your username and password");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, branch }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Wrong username or password");
      else {
        try { localStorage.setItem("npc_last_user", username.trim().toLowerCase()); } catch {}
        router.replace("/");
        router.refresh();
        return;
      }
    } catch {
      setError("Network problem. Check your connection and try again");
    }
    setBusy(false);
  }

  return (
    <div className="login-wrap">
      <div className="login-head">
        <img src="/logo.png" alt="NPC — New Print Creations" className="login-brand" />
        <h1 className="login-title">Workhub</h1>
        <p className="login-sub">{branch ? `Sign in to ${branchName(branch)}` : "Choose where you are working today"}</p>
      </div>

      {!branch ? (
        <div className="branch-cards">
          {BRANCHES.map((b) => (
            <button key={b.id} type="button" className={`branch-card br-${b.id}`} onClick={() => pick(b.id)}>
              <span className="branch-card-ico">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{BRANCH_ICON[b.id]}</svg>
              </span>
              <span className="branch-card-text">
                <span className="branch-card-name">{b.name}</span>
                <span className="branch-card-note">{BRANCH_NOTE[b.id]}</span>
              </span>
              <span className="branch-card-go" aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      ) : (
        <form className="login-card" onSubmit={login}>
          <div className="cmyk-strip" aria-hidden="true"><span /><span /><span /><span /></div>
          <div className="login-inner">
            <button type="button" className={`login-branch br-${branch}`} onClick={() => { setBranch(null); setPassword(""); setError(""); }}>
              <span className="branch-dot" />{branchName(branch)}<span className="login-branch-change">Change</span>
            </button>
            <div className="field">
              <label className="f-label" htmlFor="user">Username</label>
              <input id="user" className="text-input" autoComplete="username" autoCapitalize="none" autoFocus={!username}
                placeholder="e.g. ravi" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="field">
              <label className="f-label" htmlFor="pass">Password</label>
              <input id="pass" className="text-input" type="password" autoComplete="current-password" autoFocus={!!username}
                placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
            {error && <div className="alert alert-error">{error}</div>}
          </div>
        </form>
      )}
      <p className="muted login-foot">NPC · New Print Creations</p>
    </div>
  );
}
