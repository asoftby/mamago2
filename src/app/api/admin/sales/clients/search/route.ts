import { NextResponse } from "next/server";
import { listSalesClients } from "@/server/services/sales/salesQueries";
import { clientListSchema } from "@/server/services/sales/salesSchemas";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

/** POST: names and phone numbers must not get into the address bar or the logs. */
export async function POST(request: Request) {
  return handleWorkRequest(request, async () =>
    NextResponse.json(await listSalesClients(clientListSchema.parse(await request.json()))), { readOnly: true });
}
