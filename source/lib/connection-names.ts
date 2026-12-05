import { useSyncExternalStore } from "react";

/**
 * Names the user gives their connections ("Home", "Shop"). Keyed by the
 * dashboard's connection key, so every bill of that connection, past and
 * future, shows the name. Saved on the server with the bills when the
 * deployment has storage (lib/bill-store.ts loads them), and cached in the
 * browser.
 */

const KEY = "bill-decoder:connection-names:v1";
const EMPTY: Record<string, string> = {};
const listeners = new Set<() => void>();
let cache: Record<string, string> | null = null;

function load(): Record<string, string> {
  if (typeof window === "undefined") return EMPTY;
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    cache = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    cache = {};
  }
  return cache;
}

/** The user's name for a connection, if they gave it one. */
export function connectionName(key: string): string | undefined {
  return load()[key];
}

/** Sets a connection's name; an empty name goes back to the default label. */
export function renameConnection(key: string, name: string) {
  const next = { ...load() };
  const trimmed = name.trim().slice(0, 60);
  if (trimmed) next[key] = trimmed;
  else delete next[key];
  store(next);
  // Without server storage this answers 501 and the name stays in this browser.
  void fetch("/api/connection-names", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, name: trimmed }),
  }).catch(() => {});
}

/** Names as saved on the server (replaces the browser's copy). */
export function applyServerNames(names: Record<string, string>) {
  store({ ...names });
}

function store(next: Record<string, string>) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked: the names last for this visit only
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null; // renamed in another tab
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** All custom names. Components that show connection labels call this so they re-render on a rename. */
export function useConnectionNames(): Record<string, string> {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}
