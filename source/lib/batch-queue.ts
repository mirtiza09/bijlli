/**
 * Keeps the bills and CSV templates chosen on the Generate CSVs page in this
 * browser (IndexedDB), so the list survives switching pages or reloading.
 * Only the inputs are kept: results are not, so restored bills come back as Queued.
 */

const DB_NAME = "bill-decoder-batch";
const STORE = "queue";
const KEY = "current";

type Saved<T> = { files: File[]; templates: T };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> {
  try {
    const db = await openDb();
    return await new Promise<R>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined; // keeping the list is a convenience; the page works without it
  }
}

export const saveQueue = <T>(files: File[], templates: T) =>
  run("readwrite", (s) => s.put({ files, templates } satisfies Saved<T>, KEY));

export const loadQueue = <T>() => run<Saved<T> | undefined>("readonly", (s) => s.get(KEY));

export const clearQueue = () => run("readwrite", (s) => s.delete(KEY));
