import sharp, { type Sharp } from "sharp";

export class ImageError extends Error {
  code = "UNREADABLE_IMAGE" as const;
}

export interface PreparedImage {
  label: string;
  mediaType: "image/jpeg";
  base64: string;
  width: number;
  height: number;
}

/** Longest edge sent to the model per image. */
const MAX_EDGE = 1568;
/** Small scans are upscaled first so the zoomed tiles carry more detail. */
const MIN_WIDTH = 1400;

async function toJpeg(img: Sharp, label: string): Promise<PreparedImage> {
  const { data, info } = await img
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return { label, mediaType: "image/jpeg", base64: data.toString("base64"), width: info.width, height: info.height };
}

/**
 * Turns one bill image into three views for the model: the whole page, and
 * zoomed top and bottom halves (overlapping by 10%) so small print such as
 * rates, history tables and vertical chart labels stays legible.
 */
export async function prepareBillImages(input: Buffer): Promise<PreparedImage[]> {
  let base: Buffer;
  let width: number;
  let height: number;
  try {
    const rotated = sharp(input, { failOn: "error" }).rotate(); // apply EXIF orientation
    const meta = await rotated.clone().metadata();
    if (!meta.width || !meta.height) throw new Error("no dimensions");
    const scale = meta.width < MIN_WIDTH ? MIN_WIDTH / meta.width : 1;
    const out = await rotated
      .resize({ width: Math.round(meta.width * scale), kernel: "lanczos3" })
      .flatten({ background: "#ffffff" })
      .png()
      .toBuffer({ resolveWithObject: true });
    base = out.data;
    width = out.info.width;
    height = out.info.height;
  } catch (e) {
    throw new ImageError(
      `The file could not be read as an image (${e instanceof Error ? e.message : String(e)}). Upload a PNG or JPG bill.`,
    );
  }

  const half = Math.round(height / 2);
  const overlap = Math.round(height * 0.05);
  const topH = Math.min(height, half + overlap);
  const bottomTop = Math.max(0, half - overlap);

  return Promise.all([
    toJpeg(sharp(base), "Full bill"),
    toJpeg(sharp(base).extract({ left: 0, top: 0, width, height: topH }), "Zoom: top half"),
    toJpeg(sharp(base).extract({ left: 0, top: bottomTop, width, height: height - bottomTop }), "Zoom: bottom half"),
  ]);
}
