/**
 * Scores Level 1 extraction on the TRAINING bills against hand-labelled
 * ground truth in eval/ground-truth/<BILL_ID>.json. Used only to tune prompts;
 * test outputs are never edited by hand.
 *
 *   npm run eval -- --bills ../train/bills [--no-cache]
 */
import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { extractBill } from "../lib/extract";
import { resolveModel } from "../lib/llm";
import { toLevel1Json } from "../lib/schema";

const i = process.argv.indexOf("--bills");
const billsDir = path.resolve(i >= 0 ? process.argv[i + 1] : "../train/bills");
const useCache = !process.argv.includes("--no-cache");
const mi = process.argv.indexOf("--model");
const model = resolveModel(mi >= 0 ? process.argv[mi + 1] : undefined);
const gtDir = path.join(process.cwd(), "eval", "ground-truth");
process.env.LOG_LLM_CALLS ??= "1";

type Line = { type: string; amount: number };
const eqNum = (a: unknown, b: unknown) =>
  a === null || b === null ? a === b : typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 0.005;

function eqLines(a: Line[], b: Line[]) {
  if (a.length !== b.length) return false;
  const key = (l: Line) => `${l.type}:${l.amount.toFixed(2)}`;
  const sa = a.map(key).sort();
  const sb = b.map(key).sort();
  return sa.every((k, j) => k === sb[j]);
}

async function main() {
  const files = fs.readdirSync(gtDir).filter((f) => f.endsWith(".json"));
  let right = 0;
  let total = 0;
  for (const f of files) {
    const id = f.replace(/\.json$/, "");
    const img = fs.readdirSync(billsDir).find((n) => n.startsWith(id + "."));
    if (!img) {
      console.log(`- ${id}: image not found in ${billsDir}`);
      continue;
    }
    const gt = JSON.parse(fs.readFileSync(path.join(gtDir, f), "utf8")) as Record<string, unknown>;
    const rec = await extractBill(fs.readFileSync(path.join(billsDir, img)), id, { useCache, model });
    const got = toLevel1Json(rec.extraction.level1) as Record<string, unknown>;
    const wrong: string[] = [];
    for (const [k, v] of Object.entries(gt)) {
      total++;
      const g = got[k];
      const ok = Array.isArray(v) ? eqLines(g as Line[], v as Line[]) : typeof v === "number" || v === null ? eqNum(g, v) : g === v;
      if (ok) right++;
      else wrong.push(`${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(g)}`);
    }
    console.log(`${wrong.length ? "✘" : "✔"} ${id}: ${Object.keys(gt).length - wrong.length}/${Object.keys(gt).length}`);
    for (const w of wrong) console.log(`    ${w}`);
    for (const issue of rec.validation.issues) console.log(`    check: ${issue}`);
  }
  console.log(`\nField accuracy: ${right}/${total} (${total ? ((right / total) * 100).toFixed(1) : 0}%)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
