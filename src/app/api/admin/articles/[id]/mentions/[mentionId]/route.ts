import { NextResponse } from "next/server";
import { decideMention, listArticleMentions } from "@/server/services/sales/articleMentions";
import { mentionDecisionSchema } from "@/server/services/sales/salesSchemas";
import { handleStaffRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; mentionId: string }> }) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async (actor) => {
    const { id, mentionId } = await params;
    await decideMention(actor, id, mentionId, mentionDecisionSchema.parse(await request.json()));
    return NextResponse.json({ mentions: await listArticleMentions(id, actor.role) });
  });
}
