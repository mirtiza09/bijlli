"use client";

import type { BillFacts } from "./facts";
import type { BillIdentity } from "./identity";
import type { BillRecord } from "./schema";

/** Browser-side helpers: API calls with readable errors, and image downsizing. */

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError("NETWORK", "Could not reach the server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(err?.code ?? `HTTP_${res.status}`, err?.message ?? `Request failed (${res.status}).`);
  }
  return body as T;
}

export type ModelOption = { key: string; label: string; id: string };
export type Health = {
  configured: boolean;
  provider: string;
  /** Default model id */
  model: string;
  /** Key of the default model in `models`, if it is one of them */
  defaultModel: string | null;
  models: ModelOption[];
  keyVar: string;
};

export const api = {
  health: () => call<Health>("/api/health", { cache: "no-store" }),
  extract: (file: Blob, billId: string, model?: string | null) => {
    const form = new FormData();
    form.append("file", file, `${billId}.${file.type === "image/png" ? "png" : "jpg"}`);
    form.append("bill_id", billId);
    if (model) form.append("model", model);
    return call<{ record: BillRecord; facts: BillFacts; identity: BillIdentity }>("/api/extract", { method: "POST", body: form });
  },
  ask: (record: BillRecord, question: string, model?: string | null) =>
    call<{ answer: string }>("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ record, question, model }),
    }),
  answers: (record: BillRecord, questions: { question_id: string; question: string }[], model?: string | null) =>
    call<{ answers: Record<string, string> }>("/api/answers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ record, questions, model }),
    }),
};

/** File types a bill can be uploaded as. PDFs are turned into an image in the browser. */
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
export const ACCEPTED_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "pdf"];
export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
export const isAcceptedFile = (f: File) => ACCEPTED_TYPES.includes(f.type) || isPdf(f);

const MAX_UPLOAD = 3.8 * 1024 * 1024;
const MAX_EDGE = 2600;
/** Bills are one page, sometimes with a second page of history or notices. */
const MAX_PDF_PAGES = 2;
/** Width each PDF page is drawn at: sharper than a phone photo, well under the upload limit as JPEG. */
const PDF_WIDTH = 1800;

async function canvasToJpeg(canvas: HTMLCanvasElement, tooLarge: string): Promise<Blob> {
  for (const q of [0.92, 0.85, 0.75, 0.65]) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
    if (blob && blob.size <= MAX_UPLOAD) return blob;
  }
  throw new ApiError("BAD_REQUEST", tooLarge);
}

/** Draws the first pages of a PDF bill, stacked top to bottom, onto one white canvas. */
async function renderPdf(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy();
    const locked = e instanceof Error && e.name === "PasswordException";
    throw new ApiError(
      "UNREADABLE_IMAGE",
      locked
        ? "This PDF is password-protected. Remove the password, or upload a screenshot of the bill instead."
        : "This PDF could not be opened. Try downloading the bill again, or upload a screenshot of it.",
    );
  }
  try {
    const pages: HTMLCanvasElement[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: PDF_WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      pages.push(canvas);
    }
    if (pages.length === 0) throw new ApiError("UNREADABLE_IMAGE", "This PDF has no pages.");
    const out = document.createElement("canvas");
    out.width = Math.max(...pages.map((p) => p.width));
    out.height = pages.reduce((a, p) => a + p.height, 0);
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    let y = 0;
    for (const p of pages) {
      ctx.drawImage(p, 0, y);
      y += p.height;
    }
    return out;
  } finally {
    void task.destroy();
  }
}

/**
 * Turns an upload into an image the server accepts (under its 4 MB limit).
 * PDFs are drawn in the browser (first two pages, stacked) and sent as JPEG.
 * Images that are too large are redrawn as JPEG with the long edge capped at
 * 2600 px; smaller ones are sent untouched so the server sees the original pixels.
 */
export async function prepareUpload(file: File): Promise<Blob> {
  if (isPdf(file)) return canvasToJpeg(await renderPdf(file), "This PDF is too large to upload even after compression.");
  if (file.size <= MAX_UPLOAD && ["image/png", "image/jpeg", "image/webp"].includes(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ApiError("UNREADABLE_IMAGE", "This file could not be opened as an image. Upload a PNG, JPG or PDF bill.");
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas, "The image is too large to upload even after compression.");
}

export const pkr = (n: number | null | undefined, digits?: number) =>
  n === null || n === undefined
    ? "—"
    : `PKR ${n.toLocaleString("en-US", { minimumFractionDigits: digits ?? (Number.isInteger(n) ? 0 : 2), maximumFractionDigits: 2 })}`;

export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US"));

export function formatDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, day || 1));
  return dt.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    ...(day ? { day: "numeric" } : {}),
    month: day ? "short" : "long",
    year: "numeric",
  });
}
