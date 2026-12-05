import { errorResponse, readJson } from "@/lib/http";
import { AppError } from "@/lib/llm";
import { requireStore, setName } from "@/lib/saved-bills";

/** Renames a connection ({ key, name }); an empty name goes back to the default label. */
export async function PUT(req: Request) {
  try {
    const body = await readJson(req);
    if (typeof body.key !== "string" || !body.key || typeof body.name !== "string") {
      throw new AppError("BAD_REQUEST", "Send { key, name }.", 400);
    }
    const names = await setName(await requireStore(), body.key, body.name);
    return Response.json({ names });
  } catch (e) {
    return errorResponse(e);
  }
}
