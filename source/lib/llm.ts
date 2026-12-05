import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";

/**
 * Provider: the app always talks the Anthropic Messages API through the
 * official Anthropic SDK, either directly ("anthropic") or through
 * OpenRouter's Anthropic-compatible endpoint ("openrouter").
 * MODEL_PROVIDER picks one explicitly; otherwise OpenRouter is the default,
 * unless only ANTHROPIC_API_KEY is set.
 */
export type Provider = "anthropic" | "openrouter";

export const PROVIDER: Provider = (() => {
  const p = (process.env.MODEL_PROVIDER || "").trim().toLowerCase();
  if (p === "anthropic" || p === "openrouter") return p;
  return process.env.ANTHROPIC_API_KEY && !process.env.OPENROUTER_API_KEY ? "anthropic" : "openrouter";
})();

const PROVIDERS = {
  anthropic: {
    keyVar: "ANTHROPIC_API_KEY",
    defaultModel: "claude-sonnet-5-5",
    keyHelp: "platform.claude.com",
    name: "Anthropic",
  },
  openrouter: {
    keyVar: "OPENROUTER_API_KEY",
    defaultModel: "anthropic/claude-sonnet-5.5",
    keyHelp: "openrouter.ai/settings/keys",
    name: "OpenRouter",
  },
} as const;

const P = PROVIDERS[PROVIDER];

/** Models the app lets users pick from (ids differ per provider). */
export const MODELS = [
  { key: "haiku", label: "Haiku 5.5", ids: { anthropic: "claude-haiku-5-5", openrouter: "anthropic/claude-haiku-5.5" } },
  { key: "sonnet", label: "Sonnet 5.5", ids: { anthropic: "claude-sonnet-5-5", openrouter: "anthropic/claude-sonnet-5.5" } },
  { key: "opus", label: "Opus 5.5", ids: { anthropic: "claude-opus-5-5", openrouter: "anthropic/claude-opus-5.5" } },
] as const;
export type ModelKey = (typeof MODELS)[number]["key"];

/** Default model id: MODEL_NAME if set, else Sonnet 5.5 for the active provider. */
export const MODEL: string = process.env.MODEL_NAME || P.defaultModel;

/**
 * Resolves a model choice from a request (a key such as "sonnet", or a full
 * model id from the list) to the provider's model id. Empty means the default.
 * Anything else is rejected, so clients can't run arbitrary models.
 */
export function resolveModel(choice?: unknown): string {
  if (choice === undefined || choice === null || choice === "") return MODEL;
  const c = String(choice).trim();
  const m = MODELS.find((x) => x.key === c || x.ids[PROVIDER] === c);
  if (m) return m.ids[PROVIDER];
  if (c === MODEL) return MODEL;
  throw new AppError("BAD_REQUEST", `Unknown model "${c.slice(0, 60)}". Choose one of: ${MODELS.map((x) => x.label).join(", ")}.`, 400);
}
export const EXTRACT_EFFORT = (process.env.EXTRACT_EFFORT || "high") as "low" | "medium" | "high" | "xhigh" | "max";
export const ANSWER_EFFORT = (process.env.ANSWER_EFFORT || "medium") as "low" | "medium" | "high" | "xhigh" | "max";

/**
 * Provider-specific request fields.
 * Anthropic: server-side refusal fallback. If a safety classifier declines a
 * request, the API re-runs it on a fallback model chosen by refusal category.
 * Electricity bills should never trigger this, but it keeps a batch run from
 * failing. OpenRouter doesn't offer Anthropic's "default" fallback mode, so
 * nothing extra is sent there.
 */
export function providerParams(model: string): { betas?: string[]; fallbacks?: "default" } {
  // Only Opus has a server-side fallback; Haiku 5.5 has none.
  return PROVIDER === "anthropic" && model.startsWith("claude-opus")
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
    : {};
}

export class AppError extends Error {
  constructor(
    public code:
      | "MISSING_API_KEY"
      | "AUTH_FAILED"
      | "RATE_LIMITED"
      | "MODEL_ERROR"
      | "REFUSED"
      | "UNREADABLE_IMAGE"
      | "BAD_REQUEST"
      | "NO_CREDITS"
      | "STORAGE_OFF"
      | "NOT_FOUND",
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

const apiKey = () => (process.env[P.keyVar] || "").trim();

export function isConfigured(): boolean {
  return Boolean(apiKey());
}

/** What the UI shows about the configuration (never the key itself). */
export function configSummary() {
  const models = MODELS.map((m) => ({ key: m.key, label: m.label, id: m.ids[PROVIDER] }));
  const def = models.find((m) => m.id === MODEL);
  return {
    configured: isConfigured(),
    provider: P.name,
    model: MODEL,
    defaultModel: def?.key ?? null,
    models,
    keyVar: P.keyVar,
  };
}

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!isConfigured()) {
    throw new AppError(
      "MISSING_API_KEY",
      `${P.keyVar} is not set. Copy .env.example to .env and add your key from ${P.keyHelp}.`,
      503,
    );
  }
  client ??=
    PROVIDER === "openrouter"
      ? // OpenRouter's Anthropic-compatible Messages endpoint; the SDK appends /v1/messages.
        new Anthropic({
          baseURL: "https://openrouter.ai/api",
          apiKey: null, // don't send x-api-key
          authToken: apiKey(), // sent as Authorization: Bearer
          maxRetries: 4,
          timeout: 5 * 60 * 1000,
        })
      : new Anthropic({ apiKey: apiKey(), maxRetries: 4, timeout: 5 * 60 * 1000 });
  return client;
}

/** Maps SDK errors to user-facing AppErrors (most specific first). */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new AppError("AUTH_FAILED", `The ${P.name} API key was rejected. Check ${P.keyVar}.`, 401);
  }
  if (e instanceof Anthropic.APIError && e.status === 402) {
    return new AppError("NO_CREDITS", `The ${P.name} account has no credits left. Add credits at ${P.keyHelp.split("/")[0]}.`, 402);
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new AppError("RATE_LIMITED", "The model is rate-limited right now. Wait a moment and try again.", 429);
  }
  if (e instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(e.message)) {
      return new AppError("NO_CREDITS", `The ${P.name} account has no API credits. Add credits at ${P.keyHelp.split("/")[0]}.`, 402);
    }
    return new AppError("BAD_REQUEST", `The model rejected the request: ${e.message}`, 400);
  }
  if (e instanceof Anthropic.APIError) {
    return new AppError("MODEL_ERROR", `Model error${e.status ? ` (${e.status})` : ""}: ${e.message}`, 502);
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new AppError("MODEL_ERROR", `Could not reach the ${P.name} API. Check your connection.`, 502);
  }
  return new AppError("MODEL_ERROR", e instanceof Error ? e.message : String(e), 500);
}

/** Loads a prompt file from source/prompts (bundled with the app). */
export function loadPrompt(name: string): string {
  return fs.readFileSync(path.join(process.cwd(), "prompts", name), "utf8");
}

/**
 * Appends one model call to trajectory/api-calls.jsonl when LOG_LLM_CALLS=1
 * (the CLI turns this on). Image bytes are replaced by their size.
 */
export function logCall(entry: Record<string, unknown>) {
  if (process.env.LOG_LLM_CALLS !== "1") return;
  const dir = process.env.TRAJECTORY_DIR || path.join(process.cwd(), "..", "trajectory");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(
    path.join(dir, "api-calls.jsonl"),
    JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n",
  );
}

/** Copies request content for logging, dropping base64 image data. */
export function redactImages(content: unknown): unknown {
  return JSON.parse(
    JSON.stringify(content, (k, v) => (k === "data" && typeof v === "string" && v.length > 200 ? `<${v.length} b64 chars>` : v)),
  );
}

export function checkStop(msg: { stop_reason: string | null }) {
  if (msg.stop_reason === "refusal") {
    throw new AppError("REFUSED", "The model declined to process this request.", 422);
  }
  if (msg.stop_reason === "max_tokens") {
    throw new AppError("MODEL_ERROR", "The model's answer was cut off (max_tokens). Try again.", 502);
  }
}
