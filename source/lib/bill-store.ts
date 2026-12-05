"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { applyServerNames } from "./connection-names";
import type { BillIdentity } from "./identity";
import type { BillRecord } from "./schema";

/**
 * The user's bills. Every bill read in the chat or on the CSV page is added
 * here, and the dashboard is computed from the whole set.
 *
 * When the deployment has server storage (Netlify Blobs, Vercel Blob, or
 * local files; see lib/storage.ts), the server is the source of truth: the
 * dashboard loads every saved bill on each visit, from any device. The
 * browser keeps a copy (records in localStorage, images in IndexedDB) so the
 * page renders at once, and queues uploads and deletions so a failed request
 * is retried on the next visit. Without server storage, bills stay in the
 * browser only.
 */

export type StoredBill = {
  id: string;
  addedAt: string;
  fileName: string;
  record: BillRecord;
  /** Fingerprint of the account / reference number (never the number itself). Bills that share it are one connection. */
  connectionId?: string;
};

const KEY = "bill-decoder:bills:v1";
const EMPTY: StoredBill[] = [];
const listeners = new Set<() => void>();
let cache: StoredBill[] | null = null;

function load(): StoredBill[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed) ? (parsed as StoredBill[]) : [];
    // Older versions kept the account holder's name; drop it.
    if (cache.some((b) => "holderName" in b)) {
      cache = cache.map((b) => {
        const { holderName, ...rest } = b as StoredBill & { holderName?: string };
        void holderName;
        return rest;
      });
      try {
        localStorage.setItem(KEY, JSON.stringify(cache));
      } catch {}
    }
  } catch {
    cache = [];
  }
  return cache;
}

function save(next: StoredBill[]) {
  cache = next;
  ensureSync();
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: keep the bills for this visit only.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureSync();
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null; // another tab changed the bills
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Identifies the same bill uploaded twice (same connection, month and amounts). */
function sameBill(a: StoredBill, b: StoredBill) {
  if (a.connectionId && b.connectionId && a.connectionId !== b.connectionId) return false;
  const x = a.record.extraction.level1;
  const y = b.record.extraction.level1;
  return (
    x.provider === y.provider &&
    x.tariff === y.tariff &&
    x.sanctioned_load_kw === y.sanctioned_load_kw &&
    x.bill_month === y.bill_month &&
    x.units_consumed === y.units_consumed &&
    x.payable_within_due_date === y.payable_within_due_date
  );
}

/** Provider, tariff and load: how bills without an account fingerprint are matched to a connection. */
export function legacyConnectionKey(b: StoredBill) {
  const l = b.record.extraction.level1;
  return `${l.provider}|${l.tariff ?? "?"}|${l.sanctioned_load_kw ?? "?"}`;
}

/**
 * Adds a bill, or replaces the stored copy if the same bill was added before.
 * When the new bill carries a connection fingerprint, older bills without one
 * (added before fingerprints existed) join that connection if their provider,
 * tariff and load match and no other fingerprinted connection shares them.
 */
export function addBill(
  record: BillRecord,
  fileName: string,
  image?: Blob,
  identity?: BillIdentity,
): { bill: StoredBill; replaced: boolean } {
  const bills = load();
  const draft: StoredBill = {
    id: "",
    addedAt: new Date().toISOString(),
    fileName,
    record,
    ...(identity?.connectionId ? { connectionId: identity.connectionId } : {}),
  };
  const existing = bills.find((b) => sameBill(b, draft));
  // A re-upload that couldn't read the account number keeps what the stored copy had.
  const bill: StoredBill = {
    ...draft,
    id: existing?.id ?? crypto.randomUUID(),
    connectionId: draft.connectionId ?? existing?.connectionId,
  };
  if (!bill.connectionId) delete bill.connectionId;
  let next = existing ? bills.map((b) => (b.id === existing.id ? bill : b)) : [...bills, bill];
  if (bill.connectionId) {
    const key = legacyConnectionKey(bill);
    const rival = next.some((b) => b.connectionId && b.connectionId !== bill.connectionId && legacyConnectionKey(b) === key);
    if (!rival) {
      next = next.map((b) =>
        !b.connectionId && legacyConnectionKey(b) === key ? { ...b, connectionId: bill.connectionId } : b,
      );
    }
  }
  // Upload every bill this changed: the new one, and older ones that joined its connection.
  const changed = next.filter((b) => !bills.includes(b)).map((b) => b.id);
  updateQueue((q) => ({ ...q, put: union(q.put, changed), del: q.del.filter((d) => !changed.includes(d)) }));
  save(next);
  void (image ? putImage(bill.id, image) : Promise.resolve()).then(flush);
  return { bill, replaced: Boolean(existing) };
}

export function removeBill(id: string) {
  updateQueue((q) => ({ ...q, put: q.put.filter((p) => p !== id), del: union(q.del, [id]) }));
  save(load().filter((b) => b.id !== id));
  void deleteImage(id);
  void flush();
}

export function clearBills() {
  const ids = load().map((b) => b.id);
  updateQueue((q) => ({ ...q, put: [], del: union(q.del, ids) }));
  save([]);
  void clearImages();
  void flush();
}

/** Every stored bill (client only). */
export function getBills(): StoredBill[] {
  return typeof window === "undefined" ? EMPTY : load();
}

export function getBill(id: string | null | undefined): StoredBill | undefined {
  return id ? load().find((b) => b.id === id) : undefined;
}

/** All stored bills; empty during server rendering and the first client render. */
export function useBills(): StoredBill[] {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}

/** False until the browser has taken over, so empty states don't flash before stored bills load. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/* ------------------------------- server sync ------------------------------- */

export type StorageMode = "checking" | "server" | "browser";

/** Bills waiting to be uploaded or deleted on the server. `seeded` is set once local bills from before server storage were queued. */
type Queue = { put: string[]; del: string[]; seeded: boolean };
const QUEUE_KEY = "bill-decoder:sync-queue:v1";
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

let mode: StorageMode = "checking";
const modeListeners = new Set<() => void>();
function setMode(m: StorageMode) {
  mode = m;
  modeListeners.forEach((l) => l());
}

/** Where bills are kept on this deployment: on the server (every device) or in this browser only. */
export function useStorageMode(): StorageMode {
  return useSyncExternalStore(
    (l) => {
      modeListeners.add(l);
      ensureSync();
      return () => modeListeners.delete(l);
    },
    () => mode,
    () => "checking",
  );
}

function loadQueue(): Queue {
  try {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "null") as Queue | null;
    if (q && Array.isArray(q.put) && Array.isArray(q.del)) return q;
  } catch {}
  return { put: [], del: [], seeded: false };
}

function updateQueue(fn: (q: Queue) => Queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(fn(loadQueue())));
  } catch {}
}

let started = false;
function ensureSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  void pull();
}

/** Loads the saved bills from the server, keeps what is still waiting to upload, and sends the queue. */
async function pull() {
  let data: { storage?: string; bills?: StoredBill[]; names?: Record<string, string> };
  try {
    const res = await fetch("/api/bills", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    setMode("browser");
    return;
  }
  if (!data.storage || data.storage === "none" || !Array.isArray(data.bills)) {
    setMode("browser");
    return;
  }
  // First visit with server storage: bills already in this browser get uploaded.
  let q = loadQueue();
  if (!q.seeded) {
    updateQueue((x) => ({ ...x, seeded: true, put: union(x.put, load().map((b) => b.id)) }));
    q = loadQueue();
  }
  const local = new Map(load().map((b) => [b.id, b]));
  const waiting = q.put.map((id) => local.get(id)).filter((b): b is StoredBill => Boolean(b));
  const fromServer = data.bills.filter((b) => !q.del.includes(b.id) && !q.put.includes(b.id));
  // Images of bills removed on another device aren't needed here any more.
  const keep = new Set([...fromServer, ...waiting].map((b) => b.id));
  for (const id of local.keys()) if (!keep.has(id)) void deleteImage(id);
  setMode("server");
  if (data.names) applyServerNames(data.names);
  save([...fromServer, ...waiting].sort((a, b) => a.addedAt.localeCompare(b.addedAt)));
  await flush();
}

let flushing: Promise<void> = Promise.resolve();
/** Sends queued uploads and deletions, one at a time. Failures stay queued for the next visit. */
function flush(): Promise<void> {
  if (mode !== "server") return flushing;
  flushing = flushing.then(async () => {
    const q = loadQueue();
    for (const id of q.del) {
      const res = await fetch(`/api/bills/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
      if (res?.ok) updateQueue((x) => ({ ...x, del: x.del.filter((d) => d !== id) }));
    }
    for (const id of q.put) {
      const bill = load().find((b) => b.id === id);
      if (!bill) {
        updateQueue((x) => ({ ...x, put: x.put.filter((p) => p !== id) }));
        continue;
      }
      const form = new FormData();
      form.set("bill", JSON.stringify(bill));
      const image = await withStore<Blob>("readonly", (s) => s.get(id) as IDBRequest<Blob>);
      if (image) form.set("image", await fitForUpload(image), "bill");
      const res = await fetch(`/api/bills/${encodeURIComponent(id)}`, { method: "PUT", body: form }).catch(() => null);
      if (res?.ok) updateQueue((x) => ({ ...x, put: x.put.filter((p) => p !== id) }));
    }
  });
  return flushing;
}

/** The server takes images up to 4 MB; larger ones are re-encoded as JPEG (long edge at most 2600 px). */
async function fitForUpload(image: Blob): Promise<Blob> {
  if (image.size <= 3.8 * 1024 * 1024) return image;
  try {
    const bitmap = await createImageBitmap(image);
    const scale = Math.min(1, 2600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
      if (out && out.size <= 3.8 * 1024 * 1024) return out;
    }
  } catch {}
  return image; // the server rejects it; the bill is still saved without its image on the next try
}

/* ------------------------------- images (IndexedDB) ------------------------------- */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("bill-decoder", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("images");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction("images", mode).objectStore("images"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined; // images are optional; the dashboard works without them
  }
}

const putImage = (id: string, blob: Blob) => withStore("readwrite", (s) => s.put(blob, id));
const deleteImage = (id: string) => withStore("readwrite", (s) => s.delete(id));
const clearImages = () => withStore("readwrite", (s) => s.clear());

/** Object URL for a stored bill's image, or null if there is none. */
export function useBillImage(id: string | null | undefined): string | null {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let made: string | null = null;
    void (async () => {
      let blob = await withStore<Blob>("readonly", (s) => s.get(id) as IDBRequest<Blob>);
      // Not in this browser (added on another device): fetch the saved copy and keep it.
      if (!blob && mode !== "browser") {
        const res = await fetch(`/api/bills/${encodeURIComponent(id)}/image`).catch(() => null);
        if (res?.ok) {
          blob = await res.blob();
          void putImage(id, blob);
        }
      }
      if (!alive || !blob) return;
      made = URL.createObjectURL(blob);
      setLoaded({ id, url: made });
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return loaded && loaded.id === id ? loaded.url : null;
}
