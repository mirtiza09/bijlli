/**
 * Generates level1.csv and level2.csv from a folder of bill images and the
 * challenge templates.
 *
 *   npm run generate -- --bills ../test/bills --templates ../test/csv --out ../output
 *
 * Options: --concurrency N (default 2), --no-cache (re-extract every bill),
 *          --model haiku|sonnet|opus (default: MODEL_NAME or Sonnet 5.5)
 *          --only BILL_ID[,BILL_ID] (debug a subset; still writes full CSVs
 *          only when every bill succeeds).
 */
import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { answerQuestions, type Question } from "../lib/answer";
import { parseCsv, requireColumns, toCsv } from "../lib/csv";
import { extractBill } from "../lib/extract";
import { AppError, resolveModel } from "../lib/llm";
import { toLevel1Json, type BillRecord } from "../lib/schema";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

const billsDir = path.resolve(arg("bills", "../test/bills")!);
const templatesDir = path.resolve(arg("templates", "../test/csv")!);
const outDir = path.resolve(arg("out", "../output")!);
const concurrency = Math.max(1, Number(arg("concurrency", "2")));
const useCache = !flag("no-cache");
const model = resolveModel(arg("model"));
const only = arg("only")?.split(",").map((s) => s.trim());

process.env.LOG_LLM_CALLS ??= "1";

function findImage(billId: string): string {
  for (const ext of [".png", ".jpg", ".jpeg", ".PNG", ".JPG", ".JPEG", ".webp"]) {
    const p = path.join(billsDir, billId + ext);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`No image found for ${billId} in ${billsDir}`);
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function main() {
  const l1 = parseCsv(fs.readFileSync(path.join(templatesDir, "level1.csv"), "utf8"));
  const l2 = parseCsv(fs.readFileSync(path.join(templatesDir, "level2.csv"), "utf8"));
  requireColumns(l1.fields, ["bill_id", "json"], "level1.csv");
  requireColumns(l2.fields, ["bill_id", "question_id", "question", "answer"], "level2.csv");

  const billIds = [...new Set([...l1.rows.map((r) => r.bill_id), ...l2.rows.map((r) => r.bill_id)])].filter(
    (id) => !only || only.includes(id),
  );
  console.log(`Model ${model}; ${billIds.length} bill(s); concurrency ${concurrency}; cache ${useCache ? "on" : "off"}`);

  const failures: string[] = [];
  const records = new Map<string, BillRecord>();
  const answers = new Map<string, Map<string, string>>();

  await pool(billIds, concurrency, async (id) => {
    const t0 = Date.now();
    try {
      const rec = await extractBill(fs.readFileSync(findImage(id)), id, { useCache, model });
      records.set(id, rec);
      const qs: Question[] = l2.rows
        .filter((r) => r.bill_id === id)
        .map((r) => ({ question_id: r.question_id, question: r.question }));
      if (qs.length) answers.set(id, await answerQuestions(rec, qs, model));
      const warn = rec.validation.issues.length ? `  ⚠ ${rec.validation.issues.length} check(s) still failing` : "";
      console.log(`✔ ${id} (${((Date.now() - t0) / 1000).toFixed(1)}s, ${rec.validation.attempts} extraction attempt(s))${warn}`);
      for (const issue of rec.validation.issues) console.log(`    - ${issue}`);
    } catch (e) {
      const msg = e instanceof AppError ? `${e.code}: ${e.message}` : e instanceof Error ? e.message : String(e);
      failures.push(`${id}: ${msg}`);
      console.error(`✘ ${id}: ${msg}`);
    }
  });

  // Save per-bill extraction details for review (not a submission file).
  const detailsDir = path.join(outDir, "details");
  fs.mkdirSync(detailsDir, { recursive: true });
  for (const [id, rec] of records) fs.writeFileSync(path.join(detailsDir, `${id}.json`), JSON.stringify(rec, null, 2));

  if (failures.length) {
    console.error(`\n${failures.length} bill(s) failed; CSVs not written:\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  if (only) {
    console.log("\n--only was used: CSVs not written (details saved to output/details).");
    return;
  }

  const l1Rows = l1.rows.map((r) => ({ ...r, json: JSON.stringify(toLevel1Json(records.get(r.bill_id)!.extraction.level1)) }));
  const l2Rows = l2.rows.map((r) => ({ ...r, answer: answers.get(r.bill_id)?.get(r.question_id) ?? "" }));
  const empty = [...l1Rows.filter((r) => !r.json), ...l2Rows.filter((r) => !r.answer)];
  if (empty.length) {
    console.error(`Refusing to write CSVs: ${empty.length} empty cell(s).`);
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "level1.csv"), toCsv(l1.fields, l1Rows), "utf8");
  fs.writeFileSync(path.join(outDir, "level2.csv"), toCsv(l2.fields, l2Rows), "utf8");
  console.log(`\nWrote ${l1Rows.length} rows to ${path.join(outDir, "level1.csv")}`);
  console.log(`Wrote ${l2Rows.length} rows to ${path.join(outDir, "level2.csv")}`);
}

main().catch((e) => {
  console.error(e instanceof AppError ? `${e.code}: ${e.message}` : e);
  process.exit(1);
});
