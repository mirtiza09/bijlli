import { errorResponse } from "@/lib/http";
import { AppError } from "@/lib/llm";
import { checkId, deleteBill, MAX_IMAGE_BYTES, requireStore, SavedBillSchema, saveBill } from "@/lib/saved-bills";
import { sniffImageType } from "@/lib/storage";

/**
 * Saves a bill (multipart: `bill` = the record as JSON, `image` = the redacted
 * image, optional). Saving the same id again replaces it.
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/bills/[id]">) {
  try {
    const id = checkId((await ctx.params).id);
    const store = await requireStore();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError("BAD_REQUEST", "Send the bill as multipart form data.", 400);
    }
    let json: unknown;
    try {
      json = JSON.parse(String(form.get("bill") ?? ""));
    } catch {
      throw new AppError("BAD_REQUEST", "The bill field must be JSON.", 400);
    }
    const parsed = SavedBillSchema.safeParse(json);
    if (!parsed.success || parsed.data.id !== id) throw new AppError("BAD_REQUEST", "The bill data is invalid.", 400);

    let image: { data: Uint8Array; type: string } | undefined;
    const file = form.get("image");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_IMAGE_BYTES) throw new AppError("BAD_REQUEST", "The bill image is larger than 4 MB.", 413);
      const data = new Uint8Array(await file.arrayBuffer());
      const type = sniffImageType(data);
      if (!type) throw new AppError("UNREADABLE_IMAGE", "The bill image must be a JPEG, PNG or WebP file.", 415);
      image = { data, type };
    }
    await saveBill(store, parsed.data, image);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/bills/[id]">) {
  try {
    const id = checkId((await ctx.params).id);
    await deleteBill(await requireStore(), id);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
