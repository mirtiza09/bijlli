import { connection } from "next/server";
import { configSummary } from "@/lib/llm";

export async function GET() {
  await connection(); // evaluate at request time, not at build time
  return Response.json(configSummary());
}
