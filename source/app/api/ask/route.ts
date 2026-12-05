import { answerQuestion } from "@/lib/answer";
import { errorResponse, parseRecord, readJson } from "@/lib/http";
import { resolveModel } from "@/lib/llm";

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const model = resolveModel(body.model);
    const record = parseRecord(body.record);
    const answer = await answerQuestion(record, String(body.question ?? ""), model);
    return Response.json({ answer });
  } catch (e) {
    return errorResponse(e);
  }
}
