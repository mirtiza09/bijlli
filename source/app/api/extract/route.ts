import { extractBill, timeBudgetMs } from "@/lib/extract";
import { computeFacts } from "@/lib/facts";
import { readIdentity, toBillIdentity } from "@/lib/identity";
import { errorResponse } from "@/lib/http";
import { AppError, getClient, resolveModel } from "@/lib/llm";

export const maxDuration = 300;

const MAX_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB
const TYPES = ["image/png", "image/jpeg", "image/webp"];

export async function POST(req: Request) {
  try {
    getClient(); // fail fast with a clear message when the API key is missing
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError("BAD_REQUEST", "Send the bill as multipart form data in a field named 'file'.", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("BAD_REQUEST", "No file was uploaded.", 400);
    if (!TYPES.includes(file.type)) {
      throw new AppError("UNREADABLE_IMAGE", `Unsupported file type "${file.type || "unknown"}". Upload a PNG, JPG or WebP image.`, 415);
    }
    if (file.size > MAX_BYTES) throw new AppError("BAD_REQUEST", "The image is larger than 4 MB. Upload a smaller image.", 413);

    const billId = String(form.get("bill_id") || file.name.replace(/\.[^.]+$/, "") || "upload").slice(0, 80);
    const model = resolveModel(form.get("model"));
    const image = Buffer.from(await file.arrayBuffer());
    // The app's upload also reads which connection the bill belongs to (in
    // parallel). The CSV pipeline calls extractBill alone, so its output
    // stays free of personal identifiers.
    // On hosts with a short time limit, stop waiting for the identity read just before it;
    // without it the bill still saves, only with no grouping hint and no stored image.
    const budget = timeBudgetMs();
    const identity$ = readIdentity(image, billId, model);
    const [record, raw] = await Promise.all([
      extractBill(image, billId, { model }),
      budget === null ? identity$ : Promise.race([identity$, wait(budget + 1_500, { accountNumber: null, redactions: null })]),
    ]);
    const identity = toBillIdentity(record.extraction.level1.provider, raw);
    return Response.json({ record, facts: computeFacts(record.extraction), identity });
  } catch (e) {
    return errorResponse(e);
  }
}

const wait = <T,>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
