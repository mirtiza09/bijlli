import { z } from "zod";
import { answerQuestions } from "@/lib/answer";
import { errorResponse, parseRecord, readJson } from "@/lib/http";
import { AppError, resolveModel } from "@/lib/llm";

export const maxDuration = 300;

const Questions = z.array(z.object({ question_id: z.string().min(1), question: z.string().min(1).max(1000) })).min(1).max(50);

/** Answers a list of questions for one bill (the batch page's Level 2 step). */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const model = resolveModel(body.model);
    const record = parseRecord(body.record);
    const qs = Questions.safeParse(body.questions);
    if (!qs.success) throw new AppError("BAD_REQUEST", "questions must be a list of {question_id, question}.", 400);
    const answers = await answerQuestions(record, qs.data, model);
    return Response.json({ answers: Object.fromEntries(answers) });
  } catch (e) {
    return errorResponse(e);
  }
}
