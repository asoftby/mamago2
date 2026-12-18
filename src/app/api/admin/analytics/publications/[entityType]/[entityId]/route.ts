import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { resolveBusinessStatsRange } from "@/lib/business/publicationAnalyticsRange";
import { getPublicationReport, resolveReportPublication, type ReportEntityType } from "@/server/services/analytics/publicationReport.service";
import { getPublicationPromotionPeriods, parsePromotionHistoryCursor, PROMOTION_HISTORY_PAGE_SIZE } from "@/server/services/promotion/boostPerformance.service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ entityType: string; entityId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется авторизация" }, { status: 401 });
    if (user.role !== "ADMIN" && user.role !== "MODERATOR") return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    const { entityType: rawType, entityId } = await params;
    const entityType = rawType.toUpperCase();
    if (entityType !== "EVENT" && entityType !== "OFFER" && entityType !== "PLACE") return NextResponse.json({ error: "Некорректный тип публикации" }, { status: 400 });
    const publication = await resolveReportPublication(entityType as ReportEntityType, entityId);
    if (!publication) return NextResponse.json({ error: "Публикация не найдена" }, { status: 404 });
    const sp = request.nextUrl.searchParams;
    const headers = { "Cache-Control": "private, no-store" };
    if (sp.get("section") === "boost") {
      if (entityType === "PLACE") return NextResponse.json({ error: "Некорректный тип публикации" }, { status: 400 });
      const rawCursor = sp.get("cursor");
      const cursor = rawCursor === null ? undefined : parsePromotionHistoryCursor(rawCursor);
      if (cursor === null) return NextResponse.json({ error: "Некорректная страница" }, { status: 400 });
      const history = publication.businessId
        ? await getPublicationPromotionPeriods({ entityType, entityId, businessId: publication.businessId, cursor })
        : { periods: [], nextCursor: null, pageSize: PROMOTION_HISTORY_PAGE_SIZE };
      return NextResponse.json(history, { headers });
    }
    const range = resolveBusinessStatsRange(sp);
    if (!range) return NextResponse.json({ error: "Проверьте даты (не более 366 дней)" }, { status: 400 });
    const data = await getPublicationReport({ entityType, entityId, businessId: publication.businessId, range });
    return NextResponse.json(data, { headers });
  } catch (error) {
    console.error("[admin publication report]", error);
    return NextResponse.json({ error: "Не удалось загрузить статистику" }, { status: 500 });
  }
}
