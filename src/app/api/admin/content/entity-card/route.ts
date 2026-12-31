import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrModerator } from "@/lib/article/requireAdminOrModerator";
import { buildArticleMvpResolvedBlocks } from "@/lib/article/articleMvpRenderData";
import { ArticleBlockEntityTypeSchema } from "@/lib/publications/articleMvp";

/** Карточка ровно такой, какой её увидит читатель; `card: null` — читатель её не увидит. */
export async function GET(req: NextRequest) {
  const user = await requireAdminOrModerator();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id")?.trim() ?? "";
  const type = ArticleBlockEntityTypeSchema.safeParse(req.nextUrl.searchParams.get("type"));
  if (!id || !type.success) return NextResponse.json({ error: "id and type required" }, { status: 400 });

  const [block] = await buildArticleMvpResolvedBlocks([{ id: "preview", type: "activityCard", entityType: type.data, entityId: id }]);
  return NextResponse.json({ block: block ?? null });
}
