import { NextResponse } from "next/server";
import { clientKeySchema, sendOfferSchema } from "@/server/services/sales/salesSchemas";
import { sendOffer } from "@/server/services/sales/salesService";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

/** «Я отправил»: nothing is sent from here, the letter that was sent by hand is written down. */
export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  return handleWorkRequest(request, async (actor) => {
    const ref = clientKeySchema.parse((await context.params).key);
    return NextResponse.json(await sendOffer(actor, ref, sendOfferSchema.parse(await request.json())), { status: 201 });
  });
}
