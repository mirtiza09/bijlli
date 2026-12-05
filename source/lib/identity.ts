import { createHmac } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClient, loadPrompt, logCall, providerParams } from "./llm";
import { findBarcodes } from "./barcodes";
import { ocrLines, type OcrLine } from "./ocr";
import { labelGapBoxes, modelBoxes, redactionBoxes, type RedactBox } from "./pii";
import { prepareBillImages } from "./preprocess";

export type { RedactBox } from "./pii";

/**
 * Privacy step for the web app only. The CSV pipeline never calls this, so
 * level1.csv and the Level 2 answers stay free of personal identifiers.
 *
 * 1. Local OCR (Tesseract) finds every text line and word with its exact box.
 * 2. Rules mark long identifier numbers and the values after labels such as
 *    "Name" or "Reference No" (lib/pii.ts).
 * 3. One model call, which sees the image and the numbered OCR lines, picks
 *    the lines holding a name, address or identifier, boxes barcodes and QR
 *    codes, and reads the account / reference number. That number becomes a
 *    one-way fingerprint here and is dropped: never returned, stored or logged.
 *
 * The browser paints the boxes black before it keeps the image. If any step
 * fails, no boxes are returned and the app keeps no image.
 */

export type BillIdentity = {
  /** Stable, non-reversible ID for the connection, or null if no account number was legible. */
  connectionId: string | null;
  /** Personal details to black out, or null when they couldn't be located (the image is then not kept). */
  redactions: RedactBox[] | null;
};

const PROMPT_FILE = "identity-system.md";
const Identity = z.object({
  account_number: z.string().nullable(),
  personal_lines: z.array(z.object({ line: z.number(), text: z.string() })),
  // Barcodes, QR codes, and personal details missing from the OCR lines: [left, top, right, bottom] in pixels of the Full bill image.
  other_boxes: z.array(z.object({ kind: z.string(), box: z.array(z.number()) })),
});

const SECRET = process.env.CONNECTION_ID_SECRET || "bill-decoder/connection-id/v1";

export function fingerprint(provider: string, accountNumber: string | null): string | null {
  const digits = (accountNumber ?? "").replace(/\D/g, "");
  if (digits.length < 6) return null;
  return createHmac("sha256", SECRET).update(`${provider}:${digits}`).digest("hex").slice(0, 20);
}

const listLines = (lines: OcrLine[]) => lines.map((l) => `L${l.id}: ${l.text}`).join("\n");

/** What was found. The account number must go through fingerprint() and then be dropped. */
type RawIdentity = { accountNumber: string | null; redactions: RedactBox[] | null };

/** Never throws: a failure means no grouping hint and no image kept. */
export async function readIdentity(image: Buffer, billId: string, model: string): Promise<RawIdentity> {
  const started = Date.now();
  try {
    const [[full, top], lines, codes] = await Promise.all([prepareBillImages(image), ocrLines(image), findBarcodes(image)]);
    const content: Anthropic.Beta.BetaContentBlockParam[] = [full, top].flatMap((img) => [
      { type: "text" as const, text: `${img.label}${img === full ? ` (${img.width} × ${img.height} pixels)` : ""}:` },
      { type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 } },
    ]);
    content.push({
      type: "text",
      text: `Text lines found on the bill by OCR (top to bottom; OCR may misread some characters):\n\n${listLines(lines)}`,
    });
    const msg = await getClient().beta.messages.create({
      model,
      max_tokens: 6000,
      ...providerParams(model),
      output_config: { effort: "medium", format: betaZodOutputFormat(Identity) },
      system: [{ type: "text", text: loadPrompt(PROMPT_FILE), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
    });
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const parsed = Identity.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error("identity output did not match the schema");
    const { account_number, personal_lines, other_boxes } = parsed.data;
    // Barcodes (found locally) carry the account or reference number, so they go whole.
    const redactions = [
      ...redactionBoxes(lines, personal_lines),
      ...labelGapBoxes(lines),
      ...modelBoxes(other_boxes, full.width, full.height),
      ...codes,
    ];
    // Logged without the number, the OCR text or the personal text.
    logCall({
      purpose: "identity",
      bill_id: billId,
      model: msg.model,
      prompt_file: `prompts/${PROMPT_FILE}`,
      output: {
        account_number_found: Boolean(account_number),
        ocr_lines: lines.length,
        personal_lines_picked: personal_lines.length,
        other_boxes: other_boxes.map((b) => b.kind),
        bars: redactions.length,
        barcodes: codes.length,
      },
      stop_reason: msg.stop_reason,
      usage: msg.usage,
      ms: Date.now() - started,
    });
    return { accountNumber: account_number, redactions };
  } catch (e) {
    logCall({ purpose: "identity", bill_id: billId, error: e instanceof Error ? e.message : String(e), ms: Date.now() - started });
    return { accountNumber: null, redactions: null };
  }
}

/** Turns a raw read into what leaves the server: the fingerprint and the boxes, never the number. */
export function toBillIdentity(provider: string, raw: RawIdentity): BillIdentity {
  return { connectionId: fingerprint(provider, raw.accountNumber), redactions: raw.redactions };
}
