import { z } from "zod";
import { BillRecordSchema } from "./http";
import { AppError } from "./llm";
import { getStore, type KeyValueStore } from "./storage";

/**
 * Saved bills on the server: the same shape the browser keeps (lib/bill-store.ts),
 * validated on the way in. A record holds no personal identifiers: names and
 * addresses are never read, the account number is only a one-way fingerprint,
 * and the stored image already has its black bars painted on.
 */

const ID = /^[A-Za-z0-9-]{8,64}$/;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export const SavedBillSchema = z.object({
  id: z.string().regex(ID),
  addedAt: z.string().max(40),
  fileName: z.string().max(300),
  record: BillRecordSchema,
  connectionId: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
});
export type SavedBill = z.infer<typeof SavedBillSchema>;

const billKey = (id: string) => `bills/${id}.json`;
const imageKey = (id: string) => `images/${id}`;
const NAMES_KEY = "meta/connection-names.json";

export function checkId(id: string): string {
  if (!ID.test(id)) throw new AppError("BAD_REQUEST", "Invalid bill id.", 400);
  return id;
}

/** The store, or a clear error when the deployment has none configured. */
export async function requireStore(): Promise<KeyValueStore> {
  const store = await getStore();
  if (!store) throw new AppError("STORAGE_OFF", "Server storage isn't configured on this deployment; bills stay in your browser.", 501);
  return store;
}

/**
 * File names can carry a person's name ("Ayesha Raza bill.pdf"), and saved bills
 * are visible to everyone using this deployment, so only names that look
 * like the challenge's bill ids (KESC_0002.png) are kept as they are.
 */
export function safeFileName(bill: SavedBill): string {
  if (/^[A-Z]{2,6}_\d{2,6}\.(png|jpe?g|webp|pdf)$/.test(bill.fileName.replace(/\.\w+$/, (e) => e.toLowerCase()))) return bill.fileName;
  const l = bill.record.extraction.level1;
  const ext = bill.fileName.match(/\.(png|jpe?g|webp|pdf)$/i)?.[0].toLowerCase() ?? "";
  return `${l.provider ?? "Bill"} ${l.bill_month ?? "bill"}${ext}`;
}

export async function listBills(store: KeyValueStore): Promise<SavedBill[]> {
  const keys = (await store.list("bills/")).filter((k) => k.endsWith(".json"));
  const bills = await Promise.all(
    keys.map(async (k) => {
      const raw = await store.getJSON<unknown>(k).catch(() => null);
      const parsed = SavedBillSchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    }),
  );
  return bills.filter((b): b is SavedBill => b !== null).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export async function saveBill(store: KeyValueStore, bill: SavedBill, image?: { data: Uint8Array; type: string }) {
  // Image first, so a listed bill never points at an image that isn't there yet.
  if (image) await store.setBytes(imageKey(bill.id), image.data, image.type);
  await store.setJSON(billKey(bill.id), { ...bill, fileName: safeFileName(bill) });
}

export async function deleteBill(store: KeyValueStore, id: string) {
  await Promise.all([store.delete(billKey(id)), store.delete(imageKey(id))]);
}

export const getImage = (store: KeyValueStore, id: string) => store.getBytes(imageKey(id));

export async function getNames(store: KeyValueStore): Promise<Record<string, string>> {
  const raw = await store.getJSON<unknown>(NAMES_KEY);
  const parsed = z.record(z.string(), z.string()).safeParse(raw);
  return parsed.success ? parsed.data : {};
}

export async function setName(store: KeyValueStore, key: string, name: string): Promise<Record<string, string>> {
  const names = await getNames(store);
  const trimmed = name.trim().slice(0, 60);
  if (trimmed) names[key.slice(0, 200)] = trimmed;
  else delete names[key];
  await store.setJSON(NAMES_KEY, names);
  return names;
}
