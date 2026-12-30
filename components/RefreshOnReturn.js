"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// A receipt left open in another tab picks up bill changes when it is looked at again.
export default function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const f = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [router]);
  return null;
}
