import { NextResponse } from "next/server";
import { catalogAddSchema } from "@/server/services/sales/salesSchemas";
import { createClientFromPlace } from "@/server/services/sales/salesService";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleWorkRequest(request, async (actor) => {
    const { placeId } = catalogAddSchema.parse(await request.json());
    return NextResponse.json(await createClientFromPlace(actor, placeId), { status: 201 });
  });
}
