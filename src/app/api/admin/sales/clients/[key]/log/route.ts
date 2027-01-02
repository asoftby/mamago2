import { NextResponse } from "next/server";
import { clientKeySchema, logContactSchema } from "@/server/services/sales/salesSchemas";
import { logContact } from "@/server/services/sales/salesService";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ key: string }> }) {
  return handleWorkRequest(request, async (actor) => {
    const ref = clientKeySchema.parse((await context.params).key);
    await logContact(actor, ref, logContactSchema.parse(await request.json()));
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}
