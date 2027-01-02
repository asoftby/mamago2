import { NextResponse } from "next/server";
import { searchCatalog } from "@/server/services/sales/salesQueries";
import { catalogSearchSchema } from "@/server/services/sales/salesSchemas";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleWorkRequest(request, async () =>
    NextResponse.json({ places: await searchCatalog(catalogSearchSchema.parse(await request.json()).search) }), { readOnly: true });
}
