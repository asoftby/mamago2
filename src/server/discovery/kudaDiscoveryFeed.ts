import { loadRatingSummaries } from "@/server/services/feedback/publicReview.service";
import { resolveEventCardCta } from "@/lib/event/eventCardCta";
import { loadBookableEventCardIds } from "./eventCardBookingAvailability";
import { ActivityFormat, ActivityType, OccasionType, ScheduleMode } from "@prisma/client";
import { eventTemporalScore, KUDA_DEFAULT_HORIZON_DAYS, KUDA_SEASONAL_HORIZON_DAYS } from "@/server/discovery/eventTemporalRanking";
import type { Prisma } from "@prisma/client";
import { loadEventAvailability } from "./eventAvailability";
import prisma from "@/lib/prisma";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { activityInAnyOfCitiesWhere, activityInExactCitiesWhere } from "@/server/discovery/activityInCityWhere";
import { activityInTerritoryScopeWhere, activityInExactTerritoryScopeWhere, resolveTerritoryScope, resolveCountryScopeForTerritory } from "@/server/territory/territoryScope";
import { resolveTerritoryBySlug } from "@/server/territory/resolveTerritory";
import { resolveTerritoryCityIds } from "@/server/territory/resolveTerritoryCityIds";
import { readCrossRegionEligibility } from "@/server/discovery/crossRegionFamilySignal";
import { ALL_BELARUS_REGIONS, getDiscoveryRegionContext, isBoostForDiscoveryRegion } from "@/server/geo/boostRegionTargeting";
import { createDiscoveryPerf } from "@/server/discovery/discoveryPerf";
import type { ActivityMock } from "@/types/activity";
import { getEventEngagementScores } from "@/server/discovery/eventEngagementScores";
import { getActivityOccasionBoosts } from "@/lib/discovery/occasions";
import { activeOccasionWhere } from "@/lib/discovery/occasionUtils";
import { getBusinessQualityBoostMap, applyActivePublicationBoost, getPublicationBoostLevel } from "@/server/services/ranking/businessQualityBoost";
import {
  getWeatherRankingBoost,
  type HomeWeatherScenario,
} from "@/features/hero-weather/lib/weather-scenario-layer";
import type { TimeOfDay } from "@/features/hero-weather/model/types";
import { mapDiscoveryEventToActivityMock } from "@/server/discovery/mapDiscoveryEventToActivityMock";
import { buildEventRuntimeWhere, effectiveEventSessionStart, type EventRuntimeFilters } from "@/server/discovery/eventFilterSemantics";
import { composePromotedCards } from "@/lib/discovery/promotionComposition";
import { recordDiscoveryExposures } from "@/server/services/recommendations/RecommendationTraceService";
import { withImageDimensions } from "@/server/media/loadImageDimensionsByUrl";

function hasActiveEventRuntimeFilters(filters: EventRuntimeFilters): boolean {
  return Boolean(
    filters.categorySlugs?.length ||
      filters.genreSlugs?.length ||
      filters.occasionSlug ||
      filters.dateRange ||
      filters.free ||
      filters.priceMin !== null && filters.priceMin !== undefined ||
      filters.priceMax !== null && filters.priceMax !== undefined ||
      filters.districtId ||
      filters.metroId ||
      filters.adultOnly,
  );
}

export async function buildKudaDiscoveryWhere(cityId: string, citySlug: string, options: { format?: ActivityFormat | null; nearby?: boolean; eventFilters: EventRuntimeFilters; explicitTerritorySlug?: string | null }) {
  const now = new Date();
  const explicitTerritory = options.explicitTerritorySlug ? await resolveTerritoryBySlug(options.explicitTerritorySlug) : null;
  if (options.explicitTerritorySlug && !explicitTerritory) throw new Error("Unknown explicit territory");
  const scope = await resolveTerritoryScope(options.explicitTerritorySlug ?? citySlug);
  const primaryCityId = cityId;
  const expandedCityIds = explicitTerritory
    ? await resolveTerritoryCityIds(explicitTerritory)
    : scope ? await resolveTerritoryCityIds({ id: scope.territoryId, type: scope.type }) : [cityId];
  const strictGeo = Boolean(explicitTerritory);
  const [eligibility, targetRegionId] = await Promise.all([
    options.nearby || strictGeo ? Promise.resolve([]) : readCrossRegionEligibility(primaryCityId, expandedCityIds),
    options.nearby || strictGeo ? Promise.resolve(null) : getDiscoveryRegionContext(cityId, citySlug),
  ]);
  const pub = getPublicListingActivityWhere(now);
  // Explicit date selection is authoritative. Without it, discover the next
  // 45 days plus editorially tagged holiday/season events up to 90 days away.
  const horizon = new Date(now.getTime() + KUDA_DEFAULT_HORIZON_DAYS * 86_400_000);
  const seasonalHorizon = new Date(now.getTime() + KUDA_SEASONAL_HORIZON_DAYS * 86_400_000);
  const seasonalOccasion: Prisma.OccasionWhereInput = {
    isActive: true,
    type: { in: [OccasionType.HOLIDAY, OccasionType.SEASON] },
    editorialOnly: false,
    OR: [{ endsAt: null }, { endsAt: { gte: now } }],
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: seasonalHorizon } }] }],
  };
  const defaultWindow: Prisma.ActivityWhereInput[] = options.eventFilters.dateRange ? [] : [{
    OR: [
      { sessions: { some: { startsAt: { gte: now, lt: horizon }, withdrawnAt: null } } },
      { nextOccurrenceAt: { gte: now, lt: horizon } },
      {
        occasionLinks: { some: { occasion: seasonalOccasion } },
        OR: [
          { sessions: { some: { startsAt: { gte: now, lt: seasonalHorizon }, withdrawnAt: null } } },
          { nextOccurrenceAt: { gte: now, lt: seasonalHorizon } },
        ],
      },
      { scheduleMode: { in: [ScheduleMode.ALWAYS, ScheduleMode.ON_DEMAND] }, nextOccurrenceAt: null },
    ],
  }];
  const pubParts = (pub.AND ?? []) as Prisma.ActivityWhereInput[];
  const where: Prisma.ActivityWhereInput = { AND: [{ type: ActivityType.EVENT }, ...(options.format ? [{ format: options.format }] : options.nearby ? [{ format: { in: [ActivityFormat.OFFLINE, ActivityFormat.HYBRID] } }] : []), { OR: [
    scope
      ? strictGeo ? activityInExactTerritoryScopeWhere(scope.territoryIds) : activityInTerritoryScopeWhere(scope.territoryIds)
      : strictGeo ? activityInExactCitiesWhere(expandedCityIds) : activityInAnyOfCitiesWhere(expandedCityIds),
    ...(eligibility.length > 0 ? [{ id: { in: eligibility.map(row => row.activityId) } }] : []),
    ...(targetRegionId ? [{ boosts: { some: {
      isFreeDaily: false, purchaseRequestKey: { not: null },
      startAt: { lte: now }, endAt: { gt: now },
      OR: [
        { targetRegionIds: { has: targetRegionId } },
        { targetRegionIds: { has: ALL_BELARUS_REGIONS } },
      ],
    } } } satisfies Prisma.ActivityWhereInput] : []),
  ] }, ...buildEventRuntimeWhere(options.eventFilters, now), ...defaultWindow, ...pubParts] };
  return { where, primaryCityId, eligibility, expandedCityIds, targetRegionId };
}

/**
 * Опубликованные события (EVENT) в городе для ленты «Куда пойти».
 * Temporal relevance takes priority; ownership does not change organic position.
 * Только данные из БД (без моков и добора).
 */
export async function getKudaDiscoveryFeed(
  cityId: string,
  citySlug: string,
  currentUserId: string | null,
  options?: {
    take?: number;
    /** Max DB candidates ranked in memory (default 200). Paginated listings raise it. */
    candidatePoolCap?: number;
    /** Paginated listings skip the homepage ceiling unless an explicit candidate cap is supplied. */
    allCandidates?: boolean;
    /** Listing pages resolve image dimensions only for the visible 24 cards. */
    hydrateImages?: boolean;
    /** Rank-only projection skips media joins; card details are fetched for visible IDs. */
    rankOnly?: boolean;
    /** Hydrate only these explicit candidate IDs, preserving public visibility conditions. */
    onlyIds?: string[];
    format?: ActivityFormat | null;
    nearby?: boolean;
    eventFilters?: EventRuntimeFilters;
    explicitTerritorySlug?: string | null;
    /** Homepage only: when local options are scarce, add bounded organic candidates from Belarus. */
    homeGeoFallback?: boolean;
    weather?: {
      scenario: HomeWeatherScenario;
      timeOfDay: TimeOfDay;
    };
  },
): Promise<ActivityMock[]> {
  const perf = createDiscoveryPerf("kuda-feed");
  /** Больше кандидатов в ответе — клиент ранжирует по возрасту + показывает второй слой по engagement. */
  const take = options?.take ?? 80;
  const now = new Date();
  const runtimeFilters = options?.eventFilters ?? {
        categorySlugs: [],
        genreSlugs: [],
        dateRange: null,
        free: false,
        priceMin: null,
        priceMax: null,
        districtId: null,
        metroId: null,
        adultOnly: false,
      };
  // Candidate selection is a function of explicit discovery choices only.
  // The authenticated user ID is intentionally absent from this query.
  const { where, primaryCityId, eligibility, expandedCityIds, targetRegionId } = await buildKudaDiscoveryWhere(cityId, citySlug, { format: options?.format ?? null, nearby: options?.nearby, eventFilters: runtimeFilters, explicitTerritorySlug: options?.explicitTerritorySlug });
  perf.mark("where");

  /** Достаточно изображений, чтобы сопоставить coverImageId с ActivityImage (как на detail). */
  const GALLERY_FOR_COVER = 40;

  /** Пул кандидатов для сортировки; без избыточного findMany (было ×5 до 400 — долго на TTFB). */
  const cardRange = runtimeFilters.dateRangeForCards ? runtimeFilters.dateRange : null;
  const cardSessionDates = cardRange
    ? { gte: effectiveEventSessionStart(cardRange, now), lt: cardRange.end }
    : undefined;
  const candidateInclude = {
      images: {
        orderBy: { sortOrder: "asc" },
        take: options?.rankOnly ? 0 : GALLERY_FOR_COVER,
        select: { id: true, url: true, mediaAssetId: true },
      },
      sessions: { where: { withdrawnAt: null, startsAt: cardSessionDates }, orderBy: { startsAt: "asc" }, take: 100 },
      eventCategory: { select: { nameRu: true } },
      place: { select: { cityId: true, city: { select: { slug: true } } } },
      venue: { select: { cityId: true } },
      occasionLinks: {
        where: { occasion: { ...activeOccasionWhere(now), editorialOnly: false, type: { in: [OccasionType.HOLIDAY, OccasionType.SEASON] } } },
        select: { occasionId: true },
      },
      boosts: {
        where: { startAt: { lte: now }, endAt: { gt: now } },
        select: { id: true, isFreeDaily: true, purchaseRequestKey: true, targetRegionIds: true },
      },
  } satisfies Prisma.ActivityInclude;

  const queryOrder = [{ nextOccurrenceAt: { sort: "asc" as const, nulls: "last" as const } }, { createdAt: "desc" as const }, { id: "asc" as const }];
  const baseRows = await prisma.activity.findMany({
    where: options?.onlyIds ? { AND: [where, { id: { in: options.onlyIds } }] } : where,
    ...(!options?.allCandidates || options.candidatePoolCap != null
      ? { take: options?.allCandidates ? options.candidatePoolCap : Math.min(take * 3, options?.candidatePoolCap ?? 200) }
      : {}),
    orderBy: queryOrder,
    include: candidateInclude,
  });
  // Boosted publications can otherwise disappear before ranking when the
  // date-first candidate cap is reached (notably HOME's seven-card preview).
  // Reuse the exact same visibility/geography/date WHERE for both queries.
  const boostedRows = options?.allCandidates || options?.onlyIds ? [] : await prisma.activity.findMany({
    where: { AND: [where, { boosts: { some: {
      startAt: { lte: now }, endAt: { gt: now },
    } } }] },
    orderBy: queryOrder,
    take: 48,
    include: candidateInclude,
  });
  const byId = new Map(baseRows.map(row => [row.id, row]));
  for (const row of boostedRows) byId.set(row.id, row);
  const candidates = [...byId.values()];
  const rows = cardSessionDates ? candidates.map((row) => {
    const fallback = row.nextOccurrenceAt;
    const nextOccurrenceAt = row.sessions[0]?.startsAt ??
      (fallback && fallback >= cardSessionDates.gte && fallback < cardSessionDates.lt ? fallback : null);
    return { ...row, nextOccurrenceAt };
  }) : candidates;
  perf.mark("candidates");

  const cityIds = Array.from(
    new Set(
      rows
        .flatMap((row) => [row.cityId, row.place?.cityId, row.venue?.cityId])
        .filter((value): value is string => typeof value === "string" && value.length > 0),
    ),
  );
  const cityRows =
    cityIds.length > 0
      ? await prisma.city.findMany({
          where: { id: { in: cityIds } },
          select: { id: true, slug: true },
        })
      : [];
  const citySlugById = new Map(cityRows.map((row) => [row.id, row.slug]));
  perf.mark("cityLookup");

  const rankStart = effectiveEventSessionStart(runtimeFilters.dateRange, now);
  const rankEnd = runtimeFilters.dateRange?.end;
  const activityIds = rows.map((r) => r.id);
  const [scoreMap, availabilityById] = await Promise.all([
    getEventEngagementScores(activityIds),
    loadEventAvailability(activityIds, now, rankStart, rankEnd),
  ]);
  perf.mark("engagement");

  // Occasion boost is a soft contextual ranking signal, not a visibility rule.
  const occasionBoostMap = await getActivityOccasionBoosts(rows.map((r) => r.id));
  perf.mark("occasion");

  // Business quality boost — soft multiplier based on booking reputation.
  // Only applied when bookingCount30d >= 5. Max +10% to engagement score.
  const businessIds = Array.from(
    new Set(rows.map((r) => r.businessId).filter((id): id is string => id !== null)),
  );
  const qualityBoostMap = await getBusinessQualityBoostMap(businessIds);
  perf.mark("businessQuality");
  // Map activityId → quality multiplier via businessId
  const activityQualityBoost = new Map<string, number>(
    rows.map((r) => [
      r.id,
      r.businessId ? (qualityBoostMap.get(r.businessId) ?? 1.0) : 1.0,
    ]),
  );

  const displayRegionId = targetRegionId ?? await getDiscoveryRegionContext(cityId, citySlug);
  const eligibilityById = new Map(eligibility.map(row => [row.activityId, row]));
  const freeBoostIds = new Set<string>();
  const cards = rows.map((a) => {
    const physicalCityId = a.venue?.cityId ?? a.place?.cityId ?? a.cityId;
    const crossRegion = physicalCityId != null && !expandedCityIds.includes(physicalCityId);
    const applicableBoosts = a.boosts.filter(boost => isBoostForDiscoveryRegion(boost, displayRegionId, !crossRegion));
    const baseEngagement = (scoreMap.get(a.id) ?? 0) + (occasionBoostMap.get(a.id) ?? 0);
    const boostLevel = getPublicationBoostLevel(applicableBoosts);
    if (boostLevel === "FREE") freeBoostIds.add(a.id);
    const qualityMultiplier = activityQualityBoost.get(a.id) ?? 1.0;
    const finalEngagement = applyActivePublicationBoost(
      baseEngagement,
      boostLevel,
      qualityMultiplier,
    );

    const organic = eligibilityById.get(a.id);
    const isPromoted = applicableBoosts.some(boost => !boost.isFreeDaily);
    return { ...mapDiscoveryEventToActivityMock(a, {
      ownerFirst: Boolean(currentUserId && a.ownerUserId === currentUserId),
      hubPrimaryCityId: primaryCityId,
      engagementScore: finalEngagement,
      citySlugById,
    }), isPromoted,
      ...(crossRegion ? { crossRegionReason: organic?.reason ?? (isPromoted ? "PAID_BOOST" as const : undefined), crossRegionFamilyCount: organic?.familyCount, crossRegionOverrideId: organic?.overrideId } : {}),
    };
  });

  const temporalById = new Map(rows.map((row) => [
    row.id,
    eventTemporalScore({
      now, rankStart, rankEnd,
      nextOccurrenceAt: byId.get(row.id)?.nextOccurrenceAt ?? null,
      availability: availabilityById.get(row.id) ?? null,
      openEnded: row.scheduleMode === ScheduleMode.ALWAYS || row.scheduleMode === ScheduleMode.ON_DEMAND,
      seasonal: row.occasionLinks.length > 0,
    }),
  ]));

  cards.sort((a, b) => {
    const aWeatherBoost = options?.weather ? getWeatherRankingBoost(a, options.weather) : 0;
    const bWeatherBoost = options?.weather ? getWeatherRankingBoost(b, options.weather) : 0;
    // Time is the dominant organic signal; engagement/weather are capped so
    // long-lived boosted events cannot bury one-off events happening tomorrow.
    const aRank = (temporalById.get(a.id) ?? 0) + Math.min(12, Math.max(0, a.engagementScore ?? 0)) + aWeatherBoost;
    const bRank = (temporalById.get(b.id) ?? 0) + Math.min(12, Math.max(0, b.engagementScore ?? 0)) + bWeatherBoost;
    if (aRank !== bRank) return bRank - aRank;

    const ta = a.dateStart ? new Date(a.dateStart).getTime() : 0;
    const tb = b.dateStart ? new Date(b.dateStart).getTime() : 0;
    return ta - tb || a.id.localeCompare(b.id);
  });

  // Compose within temporal relevance bands; no irrelevant replacement or candidate loss.
  const composed = options?.onlyIds ? cards : composePromotedCards(
    cards,
    card => String(Math.floor((temporalById.get(card.id) ?? 0) / 10)),
    card => freeBoostIds.has(card.id),
  );
  let selected: ActivityMock[] = options?.allCandidates ? composed : composed.slice(0, take);
  if (!options?.rankOnly) {
    const visible = selected.flatMap(card => {
      const row = byId.get(card.id);
      return row && !card.cta && (row.bookingMode === "USE_PUBLICATION_SLOTS" || row.bookingMode === "REQUEST_ONLY") ? [row] : [];
    });
    const bookable = await loadBookableEventCardIds(visible, now);
    selected = selected.map(card => {
      const row = byId.get(card.id);
      return row && bookable.has(card.id) ? { ...card, cta: resolveEventCardCta({ ...row, hasBookableSlot: true }, now) } : card;
    });
  }
  // Do not broaden strict catalog geographic filters or exact-ID hydration.
  // Only the automatic HOME preview can fill missing local slots. External
  // candidates are ordered after local ones and never bypass visibility/date.
  if (options?.homeGeoFallback && !options.onlyIds && !options.explicitTerritorySlug &&
      !options.allCandidates && !options.nearby && selected.length < Math.min(10, take)) {
    const homeScope = await resolveTerritoryScope(citySlug);
    const countryScope = homeScope ? await resolveCountryScopeForTerritory(homeScope) : null;
    if (homeScope && countryScope && countryScope.type === "COUNTRY") {
      const country = await buildKudaDiscoveryWhere(cityId, countryScope.slug, {
        format: options.format ?? null,
        eventFilters: runtimeFilters,
        explicitTerritorySlug: countryScope.slug,
      });
      const others = await prisma.activity.findMany({
        where: { AND: [country.where, { NOT: activityInExactTerritoryScopeWhere(homeScope.territoryIds) }] },
        orderBy: [{ nextOccurrenceAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        take: 24, select: { id: true },
      });
      if (others.length) {
        const supplements = await getKudaDiscoveryFeed(cityId, countryScope.slug, null, {
          onlyIds: others.map(row => row.id),
          explicitTerritorySlug: countryScope.slug,
          eventFilters: runtimeFilters,
          hydrateImages: options.hydrateImages,
          take: Math.min(10, take) - selected.length,
        });
        const existingIds = new Set(selected.map(card => card.id));
        selected = [...selected, ...supplements.filter(card => !existingIds.has(card.id))]
          .slice(0, Math.min(10, take));
      }
    }
  }
  if (!options?.rankOnly && !options?.allCandidates && selected.length) {
    const ratings = await loadRatingSummaries("EVENT", selected.map(card => card.id));
    selected = selected.map(card => ({ ...card, ...ratings.get(card.id) }));
  }
  if (!options?.rankOnly && !options?.onlyIds) await recordDiscoveryExposures(selected, cityId, citySlug, "kuda", currentUserId);
  const result = options?.hydrateImages === false ? selected : await withImageDimensions(selected, (card) => card.image);
  perf.mark("mapSort");
  perf.log({
    citySlug,
    take,
    candidates: rows.length,
    resultCount: result.length,
    cityCount: cityRows.length,
    businessCount: businessIds.length,
    personalized: Boolean(currentUserId),
    weather: Boolean(options?.weather),
    filtered:
      hasActiveEventRuntimeFilters(runtimeFilters) ||
      Boolean(options?.format) ||
      Boolean(options?.nearby),
  });

  return result;
}

export async function countKudaDiscoveryEvents(
  cityId: string,
  citySlug: string,
  options: { format?: ActivityFormat | null; eventFilters: EventRuntimeFilters; explicitTerritorySlug?: string | null },
): Promise<number> {
  const perf = createDiscoveryPerf("kuda-count");
  const { where } = await buildKudaDiscoveryWhere(cityId, citySlug, options);
  perf.mark("where");
  const count = await prisma.activity.count({ where });
  perf.mark("count");
  perf.log({
    citySlug,
    count,
    filtered: hasActiveEventRuntimeFilters(options.eventFilters) || Boolean(options.format),
  });
  return count;
}
