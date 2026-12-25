import prisma from "@/lib/prisma";
import { excludeGhostEventDrafts } from "@/lib/business/eventListWhere";
import { resolvePlaceLogoImage } from "@/lib/place/resolvePlaceLogoImage";
import { DASHBOARD_PUBLICATIONS_LIMIT, hasPublicationStatistics, type DashboardPublication } from "@/lib/business/dashboardPublications";
import { getPerformanceMetricsByEntity, getPeriodRange, type DashboardPeriod } from "./businessWorkspace.service";

type Card = { id: string; title: string; status: string; updatedAt: Date };
type Workspace = {
  places: Card[];
  events: Card[];
  offers: Card[];
  metricsByEntity: Awaited<ReturnType<typeof getPerformanceMetricsByEntity>>;
};

/** Топ за выбранный период: опубликованные по открытиям, затем остальные по дате изменения. Владение уже проверено выборкой workspace. */
export async function getDashboardPublications(
  workspace: Workspace,
  selection: { period: DashboardPeriod; dateRange?: { start: Date; end: Date } },
): Promise<DashboardPublication[]> {
  const cards = [
    ...workspace.events.map((card) => ({ ...card, entityType: "EVENT" as const })),
    ...workspace.offers.map((card) => ({ ...card, entityType: "OFFER" as const })),
    ...workspace.places.map((card) => ({ ...card, entityType: "PLACE" as const })),
  ].filter((card) => card.status !== "DELETED");

  // Цифры событий и предложений уже посчитаны в workspace; мест там нет.
  const publishedPlaces = cards.filter((c) => c.entityType === "PLACE" && hasPublicationStatistics(c.status));
  const { from, to } = getPeriodRange(selection.period);
  const placeMetrics = publishedPlaces.length
    ? await getPerformanceMetricsByEntity({ events: [], offers: [], places: publishedPlaces, dateRange: selection.dateRange ?? { start: from, end: to } })
    : null;
  const counts = (card: (typeof cards)[number]) =>
    (card.entityType === "PLACE" ? placeMetrics : workspace.metricsByEntity)?.get(`${card.entityType}:${card.id}`);
  const rank = (card: (typeof cards)[number]) => (hasPublicationStatistics(card.status) ? (counts(card)?.opens ?? 0) : -1);

  const candidates = cards
    .sort((a, b) => rank(b) - rank(a) || b.updatedAt.getTime() - a.updatedAt.getTime())
    // Запас на пустые черновики событий, которые отсеет запрос обложек.
    .slice(0, DASHBOARD_PUBLICATIONS_LIMIT * 2);

  const ids = (type: DashboardPublication["entityType"]) => candidates.filter((c) => c.entityType === type).map((c) => c.id);
  const [events, offers, places] = await Promise.all([
    prisma.activity.findMany({
      where: { id: { in: ids("EVENT") }, ...excludeGhostEventDrafts() },
      select: { id: true, coverImageUrl: true, coverImage: { select: { publicUrl: true } } },
    }),
    prisma.offer.findMany({ where: { id: { in: ids("OFFER") } }, select: { id: true, coverImage: true } }),
    prisma.place.findMany({
      where: { id: { in: ids("PLACE") } },
      select: { id: true, logoImageId: true, images: { orderBy: { sortOrder: "asc" } } },
    }),
  ]);

  const covers = new Map<string, string | null>();
  for (const e of events) covers.set(`EVENT:${e.id}`, e.coverImage?.publicUrl ?? e.coverImageUrl);
  for (const o of offers) covers.set(`OFFER:${o.id}`, o.coverImage);
  for (const p of places) covers.set(`PLACE:${p.id}`, (resolvePlaceLogoImage(p.images, p.logoImageId) ?? p.images[0])?.url ?? null);

  const shown = candidates.filter((c) => covers.has(`${c.entityType}:${c.id}`)).slice(0, DASHBOARD_PUBLICATIONS_LIMIT);

  // Один запрос на весь список: у кого продвижение идёт сейчас.
  const shownIds = (type: "EVENT" | "OFFER") => shown.filter((c) => c.entityType === type).map((c) => c.id);
  const now = new Date();
  const boosts = await prisma.boost.findMany({
    where: { startAt: { lte: now }, endAt: { gt: now }, OR: [{ activityId: { in: shownIds("EVENT") } }, { offerId: { in: shownIds("OFFER") } }] },
    select: { activityId: true, offerId: true, endAt: true },
    orderBy: { endAt: "asc" },
  });
  // Сортировка по возрастанию: при пересечении остаётся самый поздний срок.
  const boostEnds = new Map(boosts.map((b) => [b.activityId ? `EVENT:${b.activityId}` : `OFFER:${b.offerId}`, b.endAt.toISOString()]));

  return shown.map((card) => {
    const key = `${card.entityType}:${card.id}`;
    return {
      entityType: card.entityType,
      entityId: card.id,
      title: card.title,
      status: card.status,
      coverUrl: covers.get(key) ?? null,
      boostEndsAt: boostEnds.get(key) ?? null,
    };
  });
}
