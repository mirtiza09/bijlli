import { connection } from "next/server";
import { errorResponse } from "@/lib/http";
import { getNames, listBills } from "@/lib/saved-bills";
import { getStore, storageKind } from "@/lib/storage";

/** Every saved bill and connection name, so the dashboard loads the same on any device. */
export async function GET() {
  await connection(); // read the store per request, never at build time
  try {
    const store = await getStore();
    if (!store) return Response.json({ storage: storageKind(), bills: [], names: {} }, { headers: NO_STORE });
    const [bills, names] = await Promise.all([listBills(store), getNames(store)]);
    return Response.json({ storage: store.kind, bills, names }, { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };
