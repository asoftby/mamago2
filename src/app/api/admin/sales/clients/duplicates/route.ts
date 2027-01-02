import { NextResponse } from "next/server";
import { findDuplicates } from "@/server/services/sales/salesQueries";
import { duplicateSchema } from "@/server/services/sales/salesSchemas";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleWorkRequest(request, async () =>
    NextResponse.json({ matches: await findDuplicates(duplicateSchema.parse(await request.json())) }), { readOnly: true });
}
