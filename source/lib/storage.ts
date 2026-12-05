import fs from "node:fs/promises";
import path from "node:path";

/**
 * Server-side storage for saved bills, so the dashboard shows the same
 * connections on every load and every device. One small key-value interface
 * with three backends, picked at runtime:
 *
 * - **Netlify Blobs** on Netlify (credentials injected by the platform).
 * - **Vercel Blob** (private store) on Vercel, when a Blob store is
 *   connected to the project (OIDC + BLOB_STORE_ID, or BLOB_READ_WRITE_TOKEN).
 * - **Local files** under `source/.data/` when running on your own machine.
 *
 * `BILL_STORAGE` (netlify | vercel | file | none) overrides the detection.
 * With "none" the app keeps bills in the browser only, as before.
 *
 * Keys: `bills/<id>.json` (the bill record, no personal identifiers),
 * `images/<id>` (the redacted bill image), `meta/connection-names.json`.
 */

export type StorageKind = "netlify" | "vercel" | "file" | "none";

export interface KeyValueStore {
  kind: Exclude<StorageKind, "none">;
  getJSON<T>(key: string): Promise<T | null>;
  setJSON(key: string, value: unknown): Promise<void>;
  getBytes(key: string): Promise<Uint8Array | null>;
  setBytes(key: string, data: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

export function storageKind(): StorageKind {
  const forced = (process.env.BILL_STORAGE || "").trim().toLowerCase();
  if (forced === "netlify" || forced === "vercel" || forced === "file" || forced === "none") return forced;
  const g = globalThis as { netlifyBlobsContext?: unknown };
  if (process.env.NETLIFY_BLOBS_CONTEXT || g.netlifyBlobsContext || process.env.NETLIFY === "true") return "netlify";
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "vercel";
  // On a host without a store, keep the old browser-only behaviour rather than writing to a read-only disk.
  if (process.env.VERCEL || process.env.NETLIFY) return "none";
  return "file";
}

let cached: { kind: StorageKind; store: KeyValueStore | null } | null = null;

/** The configured store, or null when bills stay in the browser only. */
export async function getStore(): Promise<KeyValueStore | null> {
  const kind = storageKind();
  if (cached?.kind === kind) return cached.store;
  const store = kind === "netlify" ? await netlifyStore() : kind === "vercel" ? await vercelStore() : kind === "file" ? fileStore() : null;
  cached = { kind, store };
  return store;
}

async function netlifyStore(): Promise<KeyValueStore> {
  const { getStore } = await import("@netlify/blobs");
  // Each Blobs request gets its own timeout. Without a signal, requests made from the
  // route handlers on Netlify never returned (the function hit its time limit instead);
  // failures are logged with the path only, never headers or tokens.
  const timedFetch: typeof fetch = async (input, init) => {
    try {
      const res = await fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
      if (!res.ok && res.status !== 404) console.error(`[blobs] ${init?.method ?? "GET"} -> ${res.status}`);
      return res;
    } catch (e) {
      console.error(`[blobs] ${init?.method ?? "GET"} failed: ${(e as Error).message}`);
      throw e;
    }
  };
  // Strong consistency: a bill saved or removed is visible on the very next load.
  const open = () => getStore({ name: "bijlli", consistency: "strong", fetch: timedFetch });
  return {
    kind: "netlify",
    async getJSON<T>(key: string) {
      return ((await open().get(key, { type: "json" })) as T | null) ?? null;
    },
    async setJSON(key, value) {
      await open().setJSON(key, value);
    },
    async getBytes(key) {
      const buf = await open().get(key, { type: "arrayBuffer" });
      return buf ? new Uint8Array(buf) : null;
    },
    async setBytes(key, data, contentType) {
      await open().set(key, toArrayBuffer(data), { metadata: { contentType } });
    },
    async delete(key) {
      await open().delete(key);
    },
    async list(prefix) {
      const { blobs } = await open().list({ prefix });
      return blobs.map((b) => b.key);
    },
  };
}

async function vercelStore(): Promise<KeyValueStore> {
  const blob = await import("@vercel/blob");
  // useCache: false reads from origin, so an overwrite or delete shows up at once (the CDN can lag up to a minute).
  const read = async (key: string) => {
    const r = await blob.get(key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return new Response(r.stream);
  };
  const write = (key: string, body: Blob | string, contentType: string) =>
    blob.put(key, body, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType, cacheControlMaxAge: 60 });
  return {
    kind: "vercel",
    async getJSON<T>(key: string) {
      const r = await read(key);
      return r ? ((await r.json()) as T) : null;
    },
    async setJSON(key, value) {
      await write(key, JSON.stringify(value), "application/json");
    },
    async getBytes(key) {
      const r = await read(key);
      return r ? new Uint8Array(await r.arrayBuffer()) : null;
    },
    async setBytes(key, data, contentType) {
      await write(key, new Blob([toArrayBuffer(data)], { type: contentType }), contentType);
    },
    async delete(key) {
      await blob.del(key);
    },
    async list(prefix) {
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await blob.list({ prefix, cursor });
        keys.push(...page.blobs.map((b) => b.pathname));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return keys;
    },
  };
}

function fileStore(): KeyValueStore {
  // Paths are spelled out as path.join(process.cwd(), ".data", …) at each call so the
  // build's file tracing stays scoped to .data/ instead of pulling in the whole project.
  const safe = (key: string) => {
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    return key;
  };
  const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";
  const writeFile = async (key: string, data: string | Uint8Array) => {
    const target = path.join(process.cwd(), ".data", safe(key));
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, target);
  };
  return {
    kind: "file",
    async getJSON<T>(key: string) {
      try {
        return JSON.parse(await fs.readFile(path.join(process.cwd(), ".data", safe(key)), "utf8")) as T;
      } catch (e) {
        if (missing(e)) return null;
        throw e;
      }
    },
    async setJSON(key, value) {
      await writeFile(key, JSON.stringify(value));
    },
    async getBytes(key) {
      try {
        return new Uint8Array(await fs.readFile(path.join(process.cwd(), ".data", safe(key))));
      } catch (e) {
        if (missing(e)) return null;
        throw e;
      }
    },
    async setBytes(key, data) {
      await writeFile(key, data);
    },
    async delete(key) {
      await fs.rm(path.join(process.cwd(), ".data", safe(key)), { force: true });
    },
    async list(prefix) {
      try {
        const names = await fs.readdir(path.join(process.cwd(), ".data", safe(prefix)));
        return names.filter((n) => !n.endsWith(".tmp")).map((n) => `${prefix}${n}`);
      } catch (e) {
        if (missing(e)) return [];
        throw e;
      }
    },
  };
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/** Image type from the file's first bytes (bill images are JPEG, PNG or WebP). */
export function sniffImageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  return null;
}
