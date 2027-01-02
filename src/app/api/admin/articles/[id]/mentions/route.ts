import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { addMention, listArticleMentions, syncArticleMentions } from "@/server/services/sales/articleMentions";
import { mentionAddSchema } from "@/server/services/sales/salesSchemas";
import { handleStaffRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async (actor) => {
    const { id } = await params;
    // An article saved before this panel existed is searched on the first look.
    if (await prisma.article.count({ where: { id, mentionsCheckedAt: null } })) await syncArticleMentions(id);
    return NextResponse.json({ mentions: await listArticleMentions(id, actor.role) });
  });
}

export async function POST(request: Request, { params }: Context) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async (actor) => {
    const { id } = await params;
    await addMention(actor, id, mentionAddSchema.parse(await request.json()));
    return NextResponse.json({ mentions: await listArticleMentions(id, actor.role) }, { status: 201 });
  });
}
