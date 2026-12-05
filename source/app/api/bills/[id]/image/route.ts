import { errorResponse } from "@/lib/http";
import { AppError } from "@/lib/llm";
import { checkId, getImage, requireStore } from "@/lib/saved-bills";
import { sniffImageType } from "@/lib/storage";

/** The saved (already redacted) image of a bill. */
export async function GET(_req: Request, ctx: RouteContext<"/api/bills/[id]/image">) {
  try {
    const id = checkId((await ctx.params).id);
    const data = await getImage(await requireStore(), id);
    if (!data) throw new AppError("NOT_FOUND", "This bill has no saved image.", 404);
    return new Response(new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer]), {
      headers: {
        "Content-Type": sniffImageType(data) ?? "application/octet-stream",
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
