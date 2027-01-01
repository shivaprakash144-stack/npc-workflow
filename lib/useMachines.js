"use client";

import { useEffect, useState } from "react";
import { MACHINE_TYPES } from "./machines";

// Machine names for dropdowns. Starts with the Production list, then adds the ones from Inventory.
export function useMachines() {
  const [machines, setMachines] = useState(() => MACHINE_TYPES.filter((m) => m !== "Other"));
  useEffect(() => {
    let alive = true;
    fetch("/api/machines", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (alive) setMachines(d.machines); })
      .catch(() => {}); // the Production list still works
    return () => { alive = false; };
  }, []);
  return machines;
}
