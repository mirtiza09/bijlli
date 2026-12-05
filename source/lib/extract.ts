import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { prepareBillImages, type PreparedImage } from "./preprocess";
import { ExtractionResult, type BillRecord } from "./schema";
import { validateExtraction } from "./validate";
import {
  AppError,
  EXTRACT_EFFORT,
  providerParams,
  MODEL,
  checkStop,
  getClient,
  loadPrompt,
  logCall,
  redactImages,
  toAppError,
} from "./llm";

const PROMPT_FILE = "extract-system.md";

function cacheDir() {
  // Serverless hosts (Vercel, Netlify / AWS Lambda) only allow writes under /tmp.
  const serverless = process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME;
  return process.env.CACHE_DIR || (serverless ? "/tmp/bill-cache" : path.join(process.cwd(), ".cache"));
}

/**
 * How long one request may spend extracting a bill, or null for no limit.
 * Netlify ends synchronous functions at about 30 s, so there the optional
 * re-read only runs when it can finish in time (EXTRACT_TIME_BUDGET_MS overrides).
 */
export function timeBudgetMs(): number | null {
  const set = Number(process.env.EXTRACT_TIME_BUDGET_MS);
  if (set > 0) return set;
  const netlify = process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || process.env.AWS_LAMBDA_FUNCTION_NAME;
  return netlify ? 26_000 : null;
}

function cacheKey(image: Buffer, system: string, model: string) {
  return crypto.createHash("sha256").update(image).update(system).update(model).update(EXTRACT_EFFORT).digest("hex").slice(0, 32);
}

function readCache(key: string): BillRecord | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(cacheDir(), `${key}.json`), "utf8")) as BillRecord;
  } catch {
    return null;
  }
}

function writeCache(key: string, rec: BillRecord) {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(path.join(cacheDir(), `${key}.json`), JSON.stringify(rec, null, 2));
  } catch {
    // caching is best-effort (e.g. read-only filesystem)
  }
}

function imageBlocks(images: PreparedImage[]): Anthropic.Beta.BetaContentBlockParam[] {
  return images.flatMap((img) => [
    { type: "text" as const, text: `${img.label}:` },
    { type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 } },
  ]);
}

/**
 * The output schema is sent as JSON Schema text in the system prompt rather
 * than as constrained decoding (output_config.format): it has ~30 nullable
 * fields, more than the structured-outputs grammar limit of 16 union-typed
 * parameters. The reply is validated with zod here instead, with one repair
 * call if it doesn't match.
 */
const OUTPUT_SCHEMA = JSON.stringify(z.toJSONSchema(ExtractionResult));
const NL = "\n";

function systemPrompt(): string {
  return [
    loadPrompt(PROMPT_FILE),
    "",
    "## Output format",
    "",
    "Reply with a single JSON object that matches this JSON Schema exactly: every property present (use null where the schema allows it and the value is not printed), no extra properties, no comments, no prose and no code fences.",
    "",
    OUTPUT_SCHEMA,
  ].join(NL);
}

/** Pulls the JSON object out of the model's text reply. */
function parseReply(text: string): { data?: ExtractionResult; error?: string } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { error: "The reply contained no JSON object." };
  let json: unknown;
  try {
    json = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    return { error: `The reply was not valid JSON: ${(e as Error).message}` };
  }
  const parsed = ExtractionResult.safeParse(json);
  if (parsed.success) return { data: parsed.data };
  return {
    error: parsed.error.issues
      .slice(0, 20)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join(NL),
  };
}

async function callModel(
  system: string,
  images: PreparedImage[],
  instruction: string,
  billId: string,
  attempt: number,
  model: string,
): Promise<ExtractionResult> {
  const client = getClient();
  let content: Anthropic.Beta.BetaContentBlockParam[] = [...imageBlocks(images), { type: "text", text: instruction }];
  let lastError = "";
  // Second pass only runs if the first reply doesn't match the schema.
  for (let pass = 1; pass <= 2; pass++) {
    const started = Date.now();
    const msg = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      ...providerParams(model),
      thinking: { type: "adaptive" },
      output_config: { effort: EXTRACT_EFFORT },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
    });
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const { data, error } = parseReply(text);
    logCall({
      purpose: "extract",
      bill_id: billId,
      attempt,
      pass,
      model: msg.model,
      prompt_file: `prompts/${PROMPT_FILE}`,
      user_content: redactImages(content),
      output: data ?? text,
      schema_error: error,
      stop_reason: msg.stop_reason,
      usage: msg.usage,
      ms: Date.now() - started,
    });
    checkStop(msg);
    if (data) return data;
    lastError = error ?? "unknown";
    content = [
      ...imageBlocks(images),
      {
        type: "text",
        text: [
          instruction,
          "",
          "Your previous reply did not match the required JSON Schema:",
          lastError,
          "",
          "Previous reply:",
          text.slice(0, 20000),
          "",
          "Reply again with the complete, corrected JSON object only.",
        ].join(NL),
      },
    ];
  }
  throw new AppError("MODEL_ERROR", `The model's reply did not match the expected format: ${lastError.split(NL)[0]}`, 502);
}

/**
 * Extracts one bill: preprocess → vision call → consistency checks → one
 * targeted re-read if checks fail. Results are cached by image hash.
 */
export async function extractBill(
  image: Buffer,
  billId = "upload",
  opts: { useCache?: boolean; model?: string } = {},
): Promise<BillRecord> {
  const model = opts.model || MODEL;
  const system = systemPrompt();
  const key = cacheKey(image, system, model);
  if (opts.useCache !== false) {
    const hit = readCache(key);
    if (hit) return { ...hit, bill_id: billId };
  }

  const started = Date.now();
  const budget = timeBudgetMs();
  const images = await prepareBillImages(image);
  try {
    const firstStart = Date.now();
    let result = await callModel(system, images, "Extract this electricity bill.", billId, 1, model);
    const firstMs = Date.now() - firstStart;
    let issues = validateExtraction(result);
    let attempts = 1;
    // The re-read takes about as long as the first read; skip it when it would run past the host's time limit.
    const timeForRetry = budget === null || Date.now() - started + firstMs < budget;

    if (issues.length > 0 && timeForRetry) {
      const retry = await callModel(
        system,
        images,
        [
          "Extract this electricity bill.",
          "",
          "A previous reading of this bill produced the JSON below, but these consistency checks failed:",
          ...issues.map((i) => `- ${i}`),
          "",
          "Look at the bill images again, focusing on the fields involved, and return the complete corrected result.",
          "If the bill itself prints numbers that don't add up, keep the printed values; never change a value just to make totals match.",
          "",
          JSON.stringify(result),
        ].join("\n"),
        billId,
        2,
        model,
      );
      attempts = 2;
      const retryIssues = validateExtraction(retry);
      if (retryIssues.length <= issues.length) {
        result = retry;
        issues = retryIssues;
      }
    }

    if (!result.readable) {
      throw new AppError(
        "UNREADABLE_IMAGE",
        result.unreadable_reason || "This image could not be read as an electricity bill.",
        422,
      );
    }

    const rec: BillRecord = { bill_id: billId, extraction: result, validation: { issues, attempts }, model };
    writeCache(key, rec);
    return rec;
  } catch (e) {
    throw toAppError(e);
  }
}
