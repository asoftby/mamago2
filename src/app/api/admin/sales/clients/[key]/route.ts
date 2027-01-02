import { NextResponse } from "next/server";
import { changeClientSchema, clientKeySchema } from "@/server/services/sales/salesSchemas";
import { changeClient } from "@/server/services/sales/salesService";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ key: string }> }) {
  return handleWorkRequest(request, async (actor) => {
    const ref = clientKeySchema.parse((await context.params).key);
    await changeClient(actor, ref, changeClientSchema.parse(await request.json()));
    return NextResponse.json({ ok: true });
  });
}
