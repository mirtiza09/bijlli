import type { OcrBox, OcrLine, OcrWord } from "./ocr";

/**
 * Decides which OCR words on a bill are personal details, and turns them
 * into black-bar boxes. Two independent layers, so one missing something
 * doesn't leave it visible:
 *
 * 1. Rules, no model: any long number (7+ digits, or 6+ mixed with letters)
 *    that isn't a money amount, a decimal or a date: account, reference,
 *    consumer, meter, CNIC, phone, invoice and payment numbers. And the
 *    value after a label such as "Name:" or "Reference No" on the same line.
 * 2. The model, which sees the image and the numbered OCR lines, names the
 *    lines (and the words in them) that hold a name, address or identifier.
 *
 * Words are boxed from OCR, so the bars sit exactly on the text.
 */

export type RedactBox = { x: number; y: number; w: number; h: number };

/** What the model points at: an OCR line, and the personal text in it (or the whole line). */
export type LinePick = { line: number; text: string };

const AMOUNT = /^[-−(]?(rs\.?|pkr)?\s*\d{1,3}(,\d{3})+(\.\d+)?\)?(cr)?$/i;
const DECIMAL = /\d\.\d/;
const digits = (s: string) => (s.match(/\d/g) ?? []).length;
const letters = (s: string) => (s.match(/[a-z]/gi) ?? []).length;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MONTH = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;

/** A token that is, on its own, an identifier-like number. */
export function isIdNumber(token: string): boolean {
  const t = token.replace(/[.,:;]+$/, "");
  if (AMOUNT.test(t) || DECIMAL.test(t) || MONTH.test(t)) return false;
  const d = digits(t);
  return d >= 7 || (d >= 6 && letters(t) > 0 && letters(t) <= 4);
}

/** Labels whose value, on the same line, is personal. The label itself stays visible. */
const LABELS = [
  "name",
  "customer name",
  "consumer name",
  "name & address",
  "name and address",
  "address",
  "father",
  "s/o",
  "d/o",
  "w/o",
  "cnic",
  "nic",
  "ntn",
  "reference no",
  "reference number",
  "ref no",
  "account no",
  "account number",
  "a/c no",
  "acct no",
  "consumer no",
  "consumer number",
  "customer no",
  "customer number",
  "customer id",
  "consumer id",
  "contract no",
  "contract number",
  "meter no",
  "meter number",
  "invoice no",
  "invoice number",
  "payment id",
  "dispatch id",
  "mobile",
  "phone",
  "cell",
];

/** Words a rule marks as personal, by index in the line. */
export function ruleWords(line: OcrLine): Set<number> {
  const hit = new Set<number>();
  const ws = line.words;
  ws.forEach((w, i) => isIdNumber(w.text) && hit.add(i));

  // "Reference No: 04 11141 …", "Name: …": the value after a label. The label must start the
  // line or end in ":" (so prose such as "consumer name and address" doesn't count). The value
  // stops at a wide gap (the next column, since OCR can join columns into one line), at the
  // next "Label:", or after 8 words.
  const lineH = line.box.y1 - line.box.y0;
  for (const after of labelEnds(line)) {
    // A word far off past a wide gap is the next column, not this label's value.
    if (after < ws.length && ws[after].box.x0 - ws[after - 1].box.x1 > lineH * 2.5) continue;
    for (let k = after; k < ws.length && k < after + 8; k++) {
      const gap = ws[k].box.x0 - ws[k - 1].box.x1;
      if (k > after && gap > lineH * 2.5) break;
      if (k > after && /:$/.test(ws[k].text) && letters(ws[k].text) > 2) break;
      hit.add(k);
    }
  }
  return hit;
}

/** Index just past each personal label on the line (a label at the line's start, or ending in ":"). */
function labelEnds(line: OcrLine): number[] {
  const ws = line.words;
  const lower = ws.map((w) => w.text.toLowerCase());
  const out: number[] = [];
  for (let i = 0; i < ws.length; i++) {
    for (const label of LABELS) {
      const parts = label.split(" ");
      if (!parts.every((p, k) => lower[i + k]?.replace(/[:.\-]+$/, "") === p)) continue;
      if (i !== 0 && !/:$/.test(ws[i + parts.length - 1].text)) continue;
      out.push(i + parts.length);
    }
  }
  return out;
}

/**
 * OCR can miss a value outright (thin print, tinted boxes): "Account Number"
 * comes back with nothing after it, or with the next column's text far off.
 * Then the empty stretch right of the label is blacked out, up to the next
 * word OCR did read (at most 40% of the page), so the unread value is
 * covered anyway.
 */
export function labelGapBoxes(lines: OcrLine[]): RedactBox[] {
  const out: RedactBox[] = [];
  for (const line of lines) {
    const ws = line.words;
    const h = line.box.y1 - line.box.y0;
    for (const after of labelEnds(line)) {
      const start = ws[after - 1].box.x1;
      const next = after < ws.length ? ws[after].box.x0 : 1;
      if (next - start <= h * 2.5) continue; // the value was read; the word rules cover it
      const end = Math.min(next - h * 0.6, start + 0.4);
      out.push(pad({ x0: start + h * 0.6, y0: line.box.y0, x1: end, y1: line.box.y1 }, 0, h * 0.35));
    }
  }
  return out;
}

/** Words of a line that the model's pick covers; the whole line if its text can't be matched. */
export function pickedWords(line: OcrLine, text: string): Set<number> {
  const tokens = new Set(text.split(/\s+/).map(norm).filter(Boolean));
  const hit = new Set<number>();
  line.words.forEach((w, i) => {
    const n = norm(w.text);
    if (n && (tokens.has(n) || [...tokens].some((t) => t.length >= 4 && (t.includes(n) || n.includes(t))))) hit.add(i);
  });
  if (hit.size === 0) line.words.forEach((_, i) => hit.add(i));
  return hit;
}

/** Pads a box a little so letters' edges don't peek out. */
function pad(b: OcrBox, px: number, py: number): RedactBox {
  const x0 = Math.max(0, b.x0 - px);
  const y0 = Math.max(0, b.y0 - py);
  const x1 = Math.min(1, b.x1 + px);
  const y1 = Math.min(1, b.y1 + py);
  return { x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0) };
}
const round = (n: number) => Math.round(n * 100_000) / 100_000;

/** One bar per run of neighbouring personal words on a line. */
function barsFor(words: OcrWord[], hit: Set<number>): RedactBox[] {
  const out: RedactBox[] = [];
  let run: OcrWord[] = [];
  const flush = () => {
    if (!run.length) return;
    const box = {
      x0: Math.min(...run.map((w) => w.box.x0)),
      y0: Math.min(...run.map((w) => w.box.y0)),
      x1: Math.max(...run.map((w) => w.box.x1)),
      y1: Math.max(...run.map((w) => w.box.y1)),
    };
    const h = box.y1 - box.y0;
    out.push(pad(box, h * 0.4, h * 0.3));
    run = [];
  };
  words.forEach((w, i) => (hit.has(i) ? run.push(w) : flush()));
  flush();
  return out;
}

/** Bars over every personal word: the rules' finds plus the model's picks. */
export function redactionBoxes(lines: OcrLine[], picks: LinePick[]): RedactBox[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const hits = new Map<number, Set<number>>();
  const add = (id: number, set: Set<number>) => {
    const cur = hits.get(id) ?? new Set<number>();
    set.forEach((i) => cur.add(i));
    hits.set(id, cur);
  };
  for (const l of lines) {
    const r = ruleWords(l);
    if (r.size) add(l.id, r);
  }
  for (const p of picks) {
    const l = byId.get(p.line);
    if (l) add(l.id, pickedWords(l, p.text));
  }
  return [...hits.entries()].flatMap(([id, set]) => {
    const line = byId.get(id)!;
    return barsFor(line.words, growToNumberPieces(line, set));
  });
}

/**
 * OCR sometimes splits one identifier into pieces ("0400 1234" + "6709"), and
 * only some of them get flagged. Take in any number piece that sits right
 * next to a flagged word, so the tail of a number isn't left showing.
 */
function growToNumberPieces(line: OcrLine, hit: Set<number>): Set<number> {
  const ws = line.words;
  const lineH = line.box.y1 - line.box.y0;
  const piece = (t: string) => digits(t) > 0 && /^[\d\-/]+[a-z]?[.,:;]*$/i.test(t) && !AMOUNT.test(t) && !DECIMAL.test(t);
  const out = new Set(hit);
  let grew = true;
  while (grew) {
    grew = false;
    for (const i of [...out]) {
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= ws.length || out.has(j) || !piece(ws[j].text)) continue;
        const gap = j > i ? ws[j].box.x0 - ws[i].box.x1 : ws[i].box.x0 - ws[j].box.x1;
        if (gap <= lineH * 1.5) {
          out.add(j);
          grew = true;
        }
      }
    }
  }
  return out;
}

/**
 * Boxes the model measured itself (barcodes, QR codes, and details OCR
 * didn't pick up), given in pixels of a width × height image. Its placement
 * is approximate, so they get a wide margin; page-sized boxes are dropped.
 */
export function modelBoxes(raw: { box: number[] }[], width: number, height: number, margin = 0.012): RedactBox[] {
  const my = (margin * width) / height;
  const out: RedactBox[] = [];
  for (const { box } of raw) {
    if (box.length !== 4 || !box.every(Number.isFinite)) continue;
    const [a, b, c, d] = box;
    if (a === c || b === d) continue;
    const r = pad({ x0: Math.min(a, c) / width, y0: Math.min(b, d) / height, x1: Math.max(a, c) / width, y1: Math.max(b, d) / height }, margin, my);
    if (r.w * r.h > 0.2) continue;
    out.push(r);
  }
  return out;
}
