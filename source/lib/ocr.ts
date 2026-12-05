import eng from "@tesseract.js-data/eng";
import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";

/**
 * Local OCR (Tesseract, English), used only to find exactly where text sits
 * on the bill so personal details can be blacked out precisely. Bill figures
 * are never read from this; extraction is done by the model.
 *
 * Boxes are fractions (0–1) of the upright image (EXIF orientation applied),
 * the same frame the browser paints in.
 */

export type OcrBox = { x0: number; y0: number; x1: number; y1: number };
export type OcrWord = { text: string; box: OcrBox };
export type OcrLine = { id: number; text: string; box: OcrBox; words: OcrWord[] };

/** Tesseract reads printed bills best with text a few dozen pixels tall. */
const MIN_WIDTH = 2000;
const MAX_WIDTH = 2600;

let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  // Language data ships with the app (@tesseract.js-data/eng); nothing is downloaded or cached to disk.
  worker ??= createWorker(eng.code, 1, { langPath: eng.langPath, gzip: eng.gzip, cacheMethod: "none" }).catch((e) => {
    worker = null;
    throw e;
  });
  return worker;
}

/** Text lines with word boxes. Throws if the image can't be read or OCR fails. */
export async function ocrLines(image: Buffer): Promise<OcrLine[]> {
  const upright = sharp(image, { failOn: "error" }).rotate();
  const meta = await upright.clone().metadata();
  const srcW = meta.autoOrient?.width ?? meta.width;
  if (!srcW) throw new Error("image has no dimensions");
  const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, srcW));
  const { data, info } = await upright
    .resize({ width, kernel: "lanczos3" })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .png()
    .toBuffer({ resolveWithObject: true });

  const w = await getWorker();
  const { data: page } = await w.recognize(data, {}, { blocks: true, text: false });
  const fx = (b: { x0: number; y0: number; x1: number; y1: number }): OcrBox => ({
    x0: b.x0 / info.width,
    y0: b.y0 / info.height,
    x1: b.x1 / info.width,
    y1: b.y1 / info.height,
  });

  const lines: OcrLine[] = [];
  for (const block of page.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        const words = line.words.filter((x) => x.text.trim()).map((x) => ({ text: x.text.trim(), box: fx(x.bbox) }));
        if (!words.length) continue;
        lines.push({ id: lines.length + 1, text: words.map((x) => x.text).join(" "), box: fx(line.bbox), words });
      }
    }
  }
  return lines;
}
