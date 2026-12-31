import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrModerator } from "@/lib/article/requireAdminOrModerator";
import { resolveArticleDynamicAfisha } from "@/server/article/resolveArticleDynamicAfisha";

/** Сколько событий увидит читатель. Показы здесь не записываются, чтобы не искажать статистику Boost. */
export async function GET(req: NextRequest) {
  const user = await requireAdminOrModerator();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const params = req.nextUrl.searchParams;
  const period = params.get("period");
  const data = await resolveArticleDynamicAfisha({
    citySlug: params.get("city"),
    occasionSlug: params.get("occasion"),
    period: period === "WEEK" || period === "WEEKEND" ? period : "ALL",
    preview: true,
  });
  return NextResponse.json({ total: data?.total ?? 0 });
}
