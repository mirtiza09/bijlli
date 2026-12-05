import { z } from "zod";
import { AppError, toAppError } from "./llm";
import { ExtractionResult, type BillRecord } from "./schema";

export function errorResponse(e: unknown): Response {
  const err = toAppError(e);
  if (!(e instanceof AppError)) console.error(e);
  return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
}

export const BillRecordSchema = z.object({
  bill_id: z.string(),
  extraction: ExtractionResult,
  validation: z.object({ issues: z.array(z.string()), attempts: z.number() }),
  model: z.string(),
});

/** Validates a bill record sent back by the browser (the server keeps no state between requests). */
export function parseRecord(value: unknown): BillRecord {
  const r = BillRecordSchema.safeParse(value);
  if (!r.success) throw new AppError("BAD_REQUEST", "The bill data sent with the question is invalid. Upload the bill again.", 400);
  return r.data;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    throw new AppError("BAD_REQUEST", "Request body must be JSON.", 400);
  }
}
