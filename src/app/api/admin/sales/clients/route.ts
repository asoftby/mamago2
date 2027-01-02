import { NextResponse } from "next/server";
import { createClientSchema } from "@/server/services/sales/salesSchemas";
import { createClient } from "@/server/services/sales/salesService";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleWorkRequest(request, async (actor) =>
    NextResponse.json(await createClient(actor, createClientSchema.parse(await request.json())), { status: 201 }));
}
