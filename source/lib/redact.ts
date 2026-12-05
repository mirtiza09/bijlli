"use client";

import type { RedactBox } from "./identity";

/**
 * Paints black bars over the personal details the server located (names,
 * addresses, account and meter numbers, barcodes), in the browser, so the
 * copy of the bill the app keeps and shows never carries them.
 *
 * Boxes are fractions of the upright image (EXIF orientation applied), the
 * same frame the server measured them in.
 */
export async function redactImage(image: Blob, boxes: RedactBox[]): Promise<Blob> {
  if (boxes.length === 0) return image;
  const bitmap = await createImageBitmap(image, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  ctx.fillStyle = "#000";
  for (const b of boxes) {
    ctx.fillRect(Math.floor(b.x * canvas.width), Math.floor(b.y * canvas.height), Math.ceil(b.w * canvas.width), Math.ceil(b.h * canvas.height));
  }
  const type = image.type === "image/png" ? "image/png" : "image/jpeg";
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  if (!out) throw new Error("The redacted image could not be saved.");
  return out;
}

/** The bill image to keep: redacted, or nothing when the personal details couldn't be located. */
export async function keepableImage(image: Blob, boxes: RedactBox[] | null): Promise<Blob | null> {
  if (!boxes) return null;
  try {
    return await redactImage(image, boxes);
  } catch {
    return null;
  }
}
