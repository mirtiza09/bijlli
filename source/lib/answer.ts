import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { calculate } from "./calculator";
import { chatFormatPrompt } from "./chat-format";
import { computeFacts } from "./facts";
import { ANSWER_EFFORT, AppError, providerParams, MODEL, checkStop, getClient, loadPrompt, logCall, toAppError } from "./llm";
import type { BillRecord } from "./schema";

const PROMPT_FILE = "answer-system.md";
const MAX_TOOL_ROUNDS = 8;

const CALCULATE_TOOL: Anthropic.Beta.BetaTool = {
  name: "calculate",
  description:
    "Evaluate an arithmetic expression exactly. Supports + - * / %, parentheses, and round(x, digits), abs, min, max, sum, avg. Example: round((151 - 156.2) / 156.2 * 100, 1)",
  strict: true,
  input_schema: {
    type: "object",
    properties: { expression: { type: "string", description: "Arithmetic expression using numbers from the bill" } },
    required: ["expression"],
    additionalProperties: false,
  },
};

export interface Question {
  question_id: string;
  question: string;
}

const AnswerSet = z.object({
  answers: z.array(z.object({ question_id: z.string(), answer: z.string() })),
});

/** The bill context every answer is grounded in (no image: answers use the extracted data + computed facts). */
export function billContext(rec: BillRecord): string {
  const { level1, extras } = rec.extraction;
  const facts = computeFacts(rec.extraction);
  return [
    "## Extracted bill fields",
    "```json",
    JSON.stringify({ ...level1, meters: extras.meters, fpa_lines: extras.fpa_lines, late_payment: extras.late_payment }, null, 1),
    "```",
    "## Fact sheet (computed in code from the bill)",
    "```json",
    JSON.stringify(facts, null, 1),
    "```",
  ].join("\n");
}

function runTool(block: Anthropic.Beta.BetaToolUseBlock): Anthropic.Beta.BetaToolResultBlockParam {
  const input = block.input as { expression?: unknown };
  if (block.name !== "calculate" || typeof input?.expression !== "string") {
    return { type: "tool_result", tool_use_id: block.id, content: "Invalid tool call: expected {expression: string}.", is_error: true };
  }
  try {
    return { type: "tool_result", tool_use_id: block.id, content: String(calculate(input.expression)) };
  } catch (e) {
    return { type: "tool_result", tool_use_id: block.id, content: e instanceof Error ? e.message : String(e), is_error: true };
  }
}

/**
 * Runs the model with the calculator tool until it gives a final answer.
 * With `format`, the final text is JSON matching that schema. `extraSystem`
 * is appended to the system prompt (the chat's Markdown + OpenUI rules).
 */
async function runWithCalculator(
  userText: string,
  purpose: string,
  billId: string,
  model: string,
  format?: ReturnType<typeof betaZodOutputFormat>,
  extraSystem?: string,
): Promise<string> {
  const client = getClient();
  const system = loadPrompt(PROMPT_FILE);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: userText }];
  const toolCalls: { expression: unknown; result: unknown }[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const started = Date.now();
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      ...providerParams(model),
      thinking: { type: "adaptive" },
      output_config: format ? { effort: ANSWER_EFFORT, format } : { effort: ANSWER_EFFORT },
      system: extraSystem
        ? [
            { type: "text", text: system },
            { type: "text", text: extraSystem, cache_control: { type: "ephemeral" } },
          ]
        : [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      tools: [CALCULATE_TOOL],
      messages,
    });

    if (res.stop_reason === "tool_use") {
      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      const results = uses.map(runTool);
      uses.forEach((u, k) => toolCalls.push({ expression: (u.input as { expression?: unknown })?.expression, result: results[k].content }));
      messages.push({ role: "assistant", content: res.content });
      messages.push({ role: "user", content: results });
      continue;
    }

    checkStop(res);
    const text = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    logCall({
      purpose,
      bill_id: billId,
      model: res.model,
      prompt_file: `prompts/${PROMPT_FILE}`,
      user_content: userText,
      tool_calls: toolCalls,
      output: text,
      usage: res.usage,
      ms: Date.now() - started,
    });
    if (!text) throw new AppError("MODEL_ERROR", "The model returned an empty answer.", 502);
    return text;
  }
  throw new AppError("MODEL_ERROR", "The model used too many calculation steps without answering.", 502);
}

/**
 * A usable answer: not empty and not a stub. In batch mode the model has once
 * returned the literal text "placeholder" for one question; such answers are
 * treated as missing, so that question is asked again.
 */
export function isRealAnswer(answer: string): boolean {
  const t = answer.trim();
  if (t.length < 12) return false;
  return !/^(placeholder|todo|tbd|n\/a|answer( here)?|\.{3}|…|lorem ipsum.*)\.?$/i.test(t);
}

/** Answers a fixed list of questions for one bill (used for level2.csv and the app's batch mode). */
export async function answerQuestions(rec: BillRecord, questions: Question[], model = MODEL): Promise<Map<string, string>> {
  try {
    const out = new Map<string, string>();
    let pending = questions;
    for (let attempt = 1; attempt <= 2 && pending.length; attempt++) {
      const text = await runWithCalculator(
        [
          billContext(rec),
          "",
          "## Questions",
          "Answer each question separately. Return one entry per question_id.",
          ...pending.map((q) => `- ${q.question_id}: ${q.question}`),
        ].join("\n"),
        "answer_batch",
        rec.bill_id,
        model,
        betaZodOutputFormat(AnswerSet),
      );
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        continue;
      }
      const parsed = AnswerSet.safeParse(json);
      if (!parsed.success) continue;
      for (const a of parsed.data.answers) {
        if (isRealAnswer(a.answer) && pending.some((q) => q.question_id === a.question_id)) out.set(a.question_id, a.answer.trim());
      }
      pending = pending.filter((q) => !out.has(q.question_id));
    }
    if (pending.length) {
      throw new AppError("MODEL_ERROR", `No answer produced for ${pending.map((q) => q.question_id).join(", ")}.`, 502);
    }
    return out;
  } catch (e) {
    throw toAppError(e);
  }
}

/** Answers one free-form question from the app. */
export async function answerQuestion(rec: BillRecord, question: string, model = MODEL): Promise<string> {
  const q = question.trim();
  if (!q) throw new AppError("BAD_REQUEST", "Type a question about the bill.", 400);
  if (q.length > 1000) throw new AppError("BAD_REQUEST", "Questions are limited to 1,000 characters.", 400);
  try {
    return await runWithCalculator(
      [billContext(rec), "", "## Question", q, "", "Answer for the chat panel, following the chat answer rules."].join("\n"),
      "answer_single",
      rec.bill_id,
      model,
      undefined,
      chatFormatPrompt(),
    );
  } catch (e) {
    throw toAppError(e);
  }
}
