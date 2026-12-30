"use client";

// "Back" returns to the page the user actually came from, looking the way they left it.
import { useEffect, useState } from "react";

const TRAIL = "npc_trail";
let poppedAt = 0; // set by any back / forward: our arrow, the browser button or a phone swipe
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { poppedAt = Date.now(); });
  // Remember how far down the page was when something on it was tapped.
  document.addEventListener("click", () => {
    try { sessionStorage.setItem(`npc_scroll:${window.location.pathname}`, String(window.scrollY)); } catch {}
  }, true);
}
const isReturning = () => Date.now() - poppedAt < 5000;
const read = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } };
const write = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };

// Called by Shell on every page. The new-job form is left out: saving it replaces it in history.
export function recordPage(path) {
  poppedAt = 0;
  if (path === "/jobs/new") return;
  const trail = read(TRAIL) || [];
  if (trail[trail.length - 1] === path) return;
  if (trail[trail.length - 2] === path) trail.pop();
  else trail.push(path);
  write(TRAIL, trail.slice(-30));
}
export function hasPreviousPage(path) {
  const trail = read(TRAIL) || [];
  return window.history.length > 1 && trail.length > (trail[trail.length - 1] === path ? 1 : 0);
}

// useState that comes back with its last value after Back, and starts fresh otherwise.
export function useReturnState(key, initial) {
  const k = `npc_state:${key}`;
  const [v, setV] = useState(() => (typeof window !== "undefined" && isReturning() ? read(k) ?? initial : initial));
  useEffect(() => { write(k, v); }, [k, v]);
  return [v, setV];
}

// Scrolls back to the same row once the list has loaded. Returns true when arriving by Back.
export function useReturnScroll(ready) {
  const [back] = useState(() => typeof window !== "undefined" && isReturning());
  useEffect(() => {
    if (!ready || !back) return;
    const y = Number(sessionStorage.getItem(`npc_scroll:${window.location.pathname}`)) || 0;
    const f = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(f);
  }, [ready, back]);
  return back;
}
