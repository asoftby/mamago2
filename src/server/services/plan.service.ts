import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";
import { Prisma, PlanItemSource, type PlanVisibility } from "@prisma/client";
import { planActivityCountsQuery } from "@/server/services/planActivityCountsQuery";
import { prisma } from "@/lib/prisma";
import { trackUserEvent } from "@/server/services/analytics/AnalyticsEventService";
import { resolveRouteForUserSave } from "@/server/services/route.service";
import type { ExternalParticipationState } from "@/features/my-plan/lib/externalParticipation";
import type { EventCardCta } from "@/lib/event/eventCardCta";
import type { PlanBookingState } from "@/server/family/planBookingPure";
import type { PublicationPriceMode } from "@/domain/pricing/normalizedPrice";
import { resolveMyPlanItemEffectiveTime } from "@/features/my-plan/lib/scenarioProjection";
import { listActivitySessionsForPlanItems } from "./dayScenario.service";
import { resolvePlanActivityOccurrence } from "@/server/services/planOccurrence.service";
import {
  NOT_CANCELLED,
  activePlanScopeFor,
  familyIdForWrite,
  familyReadsEnabled,
  planScopeFor,
} from "@/server/family/familyAccess";
import { fanOutItemsToDigestTargets, fanOutItemsToFamilyMembers } from "@/server/family/planRecipients";

/** Статья в плане: slug и город — для ссылки, рубрика и анонс — для экрана пункта (без contentJson). */
const planOfferSelect = { id: true, title: true, slug: true, coverImage: true, priceFrom: true, priceText: true, place: { select: { city: { select: { slug: true } } } } } as const;

const planArticleSelect = {
  slug: true,
  excerpt: true,
  category: { select: { nameRu: true } },
  city: { select: { slug: true } },
} as const;

const planActivitySelect = {
  id: true,
  slug: true,
  title: true,
  type: true,
  coverImageUrl: true,
  ageLabel: true,
  ageMinMonths: true,
  eventCategory: { select: { nameRu: true } },
  priceMode: true,
  priceFrom: true,
  priceText: true,
  currency: true,
  status: true,
  owner: {
    select: {
      business: { select: { operationalStatus: true } },
    },
  },
  place: {
    select: {
      title: true,
      shortAddress: true,
      formattedAddr: true,
      customAddress: true,
      city: { select: { name: true, slug: true } },
    },
  },
  venue: {
    select: {
      title: true,
      addressLine: true,
      kind: true,
      place: {
        select: {
          title: true,
          shortAddress: true,
          formattedAddr: true,
          customAddress: true,
          city: { select: { name: true, slug: true } },
        },
      },
    },
  },
  scheduleJson: true,
  scheduleMode: true,
  bookingEnabled: true,
  bookingMode: true,
  businessId: true,
};

/**
 * PlanItem.date is nullable (undated intentions, Family Core B0). Every list
 * that renders a day/week/calendar must only see dated rows. Queries that
 * already constrain `date` (equality / gte / lte) exclude NULL implicitly;
 * queries without a date constraint must add this filter explicitly.
 */
const DATED = { date: { not: null } } as const;

export type PlanItemWithActivity = {
  id: string;
  userId: string;
  activityId: string | null;
  offerId?: string | null;
  offer?: { id: string; title: string; slug: string | null; coverImage: string | null; priceFrom: number | null; priceText: string | null; place: { city: { slug: string } | null } | null } | null;
  /** Present on persisted rows; synthetic UI items may omit */
  routeId?: string | null;
  planRouteSlug?: string | null;
  placeId?: string | null;
  planPlaceSlug?: string | null;
  articleId?: string | null;
  date: string;
  startsAt: Date | null;
  /** Read-side projection, not a persisted session selection. */
  effectiveStartsAt?: Date | null;
  eventSessionCount?: number;
  externalParticipation?: ExternalParticipationState | null;
  booking?: PlanBookingState | null;
  eventCta?: EventCardCta | null;
  eventPublic?: boolean;
  status?: "PROPOSED" | "CONFIRMED" | "CANCELLED";
  title: string | null;
  coverImageUrl: string | null;
  createdAt: Date;
  /** Origin of the entry. The card type is decided by the catalog link (planItemLinkKind), not by this. */
  source?: PlanItemSource;
  /** «Сценарий дня»: the scenario that created the entry (null/absent for any other entry). */
  scenarioId?: string | null;
  /** Where the time of a scenario point comes from: a real session or the engine's suggestion. */
  timeType?: "CONFIRMED" | "SUGGESTED" | null;
  pinned?: boolean;
  entryType?: "EVENT" | "ACTIVITY" | "TASK" | null;
  childId?: string | null;
  endsAt?: Date | null;
  dueAt?: Date | null;
  dueHasTime?: boolean;
  locationText?: string | null;
  notes?: string | null;
  tags?: string[];
  /** Ключ категории ручного пункта (planItemCategory); null у каталожных. */
  category?: string | null;
  reminderEnabled?: boolean | null;
  /** За сколько минут напомнить; null = по общему расписанию уведомлений. */
  reminderLeadMinutes?: number | null;
  /** Exact persisted reminder instant; null falls back to offset calculation. */
  reminderAt?: Date | null;
  /** Взрослый член семьи, на кого ручное дело; null = не задано. */
  assigneeUserId?: string | null;
  /** Family Core: audience + version for edit-conflict checks (persisted rows). */
  visibility?: PlanVisibility;
  updatedAt?: Date;
  /** Только у пунктов-статей (articleId); см. planArticleSelect. */
  article?: {
    slug: string | null;
    excerpt: string | null;
    category: { nameRu: string } | null;
    city: { slug: string } | null;
  } | null;
  activity: {
    id: string;
    slug: string | null;
    title: string;
    type: string;
    coverImageUrl: string | null;
    ageLabel: string | null;
    ageMinMonths?: number | null;
    eventCategory: { nameRu: string } | null;
    priceMode?: PublicationPriceMode | null;
    priceFrom: number | null;
    priceText: string | null;
    currency: string | null;
    status: string;
    owner: {
      business: { operationalStatus: string } | null;
    } | null;
    place: {
      title?: string | null;
      shortAddress: string | null;
      formattedAddr: string | null;
      customAddress: string | null;
      city: { name: string; slug?: string | null } | null;
    } | null;
    venue: {
      title?: string | null;
      addressLine: string | null;
      kind: string;
      place: {
        title?: string | null;
        shortAddress: string | null;
        formattedAddr: string | null;
        customAddress: string | null;
        city: { name: string; slug?: string | null } | null;
      } | null;
    } | null;
    /** Режим участия / ссылка на билеты — см. resolveActivityParticipationCta */
    scheduleJson?: unknown;
    scheduleMode?: string | null;
    bookingEnabled?: boolean | null;
    bookingMode?: string | null;
    businessId?: string | null;
  } | null;
};
export type PlanReminderCandidate = PlanItemWithActivity;

/**
 * Current number of users (families, with FAMILY_CORE_READS on) who have each
 * activity in My Plan. PlanItem is the source of truth: removing an item lowers
 * the count, while moving/re-adding the same activity for another date still
 * counts one. With the flag on, two adults sharing a family count once.
 */
export async function countPlanUsersByActivity(
  activityIds: string[],
): Promise<Map<string, number>> {
  if (activityIds.length === 0) return new Map();

  // SQL deduplicates the same plan counting unit that planCountUnit uses:
  // family ID when present, otherwise user ID. Legacy (flag off) counts users
  // across all statuses; family reads exclude CANCELLED.
  const rows = await prisma.$queryRaw<Array<{ activityId: string; total: bigint }>>(
    planActivityCountsQuery(activityIds, familyReadsEnabled()),
  );
  return new Map(rows.map(({ activityId, total }) => [activityId, Number(total)]));
}

/**
 * Candidate for tomorrow's plan digest notification.
 * Reuses PlanItemWithActivity shape which covers all fields needed
 * for building digest context (activity title, place, venue, city, startsAt).
 */
export type PlanTomorrowDigestCandidate = PlanItemWithActivity & {
  child?: { name: string | null } | null;
  assignee?: { displayName: string | null } | null;
  place?: NonNullable<PlanItemWithActivity["activity"]>["place"];
  venuePlace?: NonNullable<PlanItemWithActivity["activity"]>["place"];
  activityCity?: { name: string; slug: string } | null;
  venueCity?: { name: string; slug: string } | null;
  activity: (NonNullable<PlanItemWithActivity["activity"]> & {
    cityId?: string | null;
    venue: (NonNullable<NonNullable<PlanItemWithActivity["activity"]>["venue"]> & {
      cityId?: string | null;
    }) | null;
  }) | null;
};

const digestRelations = {
  activity: { select: {
    ...planActivitySelect,
    cityId: true,
    venue: { select: { ...planActivitySelect.venue.select, cityId: true } },
  } },
  article: { select: planArticleSelect },
  offer: { select: planOfferSelect },
  place: { select: planActivitySelect.place.select },
  venuePlace: { select: planActivitySelect.place.select },
  child: { select: { name: true } },
  assignee: { select: { displayName: true } },
} satisfies Prisma.PlanItemInclude;

/** One batched lookup per relation type, never per plan item/recipient. */
async function enrichDigestRows<T extends PlanTomorrowDigestCandidate>(rows: T[]): Promise<T[]> {
  const cityIds = [...new Set(rows.flatMap((row) =>
    [row.activity?.cityId, row.activity?.venue?.cityId].filter((id): id is string => !!id),
  ))];
  const [cities, sessions] = await Promise.all([
    cityIds.length ? prisma.city.findMany({ where: { id: { in: cityIds } }, select: { id: true, name: true, slug: true } }) : [],
    listActivitySessionsForPlanItems(rows.filter((row) => row.startsAt == null && row.activityId != null)),
  ]);
  const cityById = new Map(cities.map((city) => [city.id, city]));
  return rows.map((row) => ({
    ...row,
    activityCity: cityById.get(row.activity?.cityId ?? "") ?? null,
    venueCity: cityById.get(row.activity?.venue?.cityId ?? "") ?? null,
    startsAt: resolveMyPlanItemEffectiveTime({
      startsAt: row.startsAt,
      sessions: (sessions.get(`${row.activityId}|${row.date}`) ?? []).map((startsAt) => ({ startsAt })),
    }, null),
  }));
}


/**
 * Add or update an activity in user's plan for a specific date.
 * If the same activity already exists in the plan (any date), updates the date.
 * Prevents duplicate plan entries for the same activity.
 */
export async function addPlanItem(
  userId: string,
  activityId: string | null,
  date: string,
  startsAt?: Date,
  title?: string,
  coverImageUrl?: string,
  /** Family Core M4c: audience of a NEW item (existing items keep theirs). Default FAMILY. */
  visibility?: PlanVisibility,
  tx: Pick<Prisma.TransactionClient, "planItem" | "experience"> = prisma,
): Promise<{ id: string; created: boolean }> {
  // Only deduplicate when activityId is present
  if (activityId) {
    const occurrence = await resolvePlanActivityOccurrence({ userId, activityId, date }, tx);
    if (occurrence.kind === "update") {
      const before = await tx.planItem.findUnique({
        where: { id: occurrence.planItemId },
        select: { date: true, startsAt: true, familyId: true, visibility: true },
      });
      const updated = await tx.planItem.update({
        where: { id: occurrence.planItemId },
        data: { date, startsAt: startsAt ?? null, title: title ?? null, coverImageUrl: coverImageUrl ?? null },
        select: { id: true },
      });
      if (before && (before.date !== date || (before.startsAt?.getTime() ?? null) !== (startsAt?.getTime() ?? null))) {
        // Family Core M4a: a date/time change is a significant action (blocks FAMILY -> PRIVATE
        // when made by another adult). Best-effort: trackUserEvent never throws.
        await trackUserEvent({
          userId,
          eventType: "PLAN_ITEM_RESCHEDULED",
          familyId: before.familyId,
          planVisibility: before.visibility,
          meta: { planItemId: updated.id },
        });
      }
      return { ...updated, created: false };
    }
    if (occurrence.kind === "completed_same_date") {
      return { id: occurrence.planItemId, created: false };
    }
  }

  const created = await tx.planItem.create({
    data: { userId, familyId: await familyIdForWrite(userId), ...(visibility ? { visibility } : {}), activityId: activityId ?? null, date, startsAt: startsAt ?? null, title: title ?? null, coverImageUrl: coverImageUrl ?? null },
    select: { id: true },
  });
  return { ...created, created: true };
}

/**
 * Добавить маршрут в план на дату (дедупликация по userId + routeId).
 */
export async function addRoutePlanItem(
  userId: string,
  routeId: string,
  date: string,
  routeSlug?: string | null,
  options?: { title?: string | null; coverImageUrl?: string | null; visibility?: PlanVisibility }
): Promise<{ id: string }> {
  const resolved = await resolveRouteForUserSave(routeId, routeSlug);
  if (resolved) {
    const existing = await prisma.planItem.findFirst({
      where: { ...(await activePlanScopeFor(userId)), routeId: resolved.id },
      select: { id: true },
    });
    if (existing) {
      return prisma.planItem.update({
        where: { id: existing.id },
        data: {
          date,
          title: resolved.title,
          coverImageUrl: resolved.coverImageUrl,
          activityId: null,
          planRouteSlug: null,
        },
        select: { id: true },
      });
    }

    return prisma.planItem.create({
      data: {
        userId,
        familyId: await familyIdForWrite(userId),
        ...(options?.visibility ? { visibility: options.visibility } : {}),
        routeId: resolved.id,
        planRouteSlug: null,
        activityId: null,
        date,
        title: resolved.title,
        coverImageUrl: resolved.coverImageUrl,
      },
      select: { id: true },
    });
  }

  void routeSlug;
  void options;
  throw new Error("Route not found");
}

type ResolvedPlaceForSave = {
  id: string;
  slug: string | null;
  title: string;
  coverImageUrl: string | null;
};

async function resolvePlaceForUserSave(
  placeId?: string | null,
  placeSlug?: string | null,
): Promise<ResolvedPlaceForSave | null> {
  const select = {
    id: true,
    slug: true,
    title: true,
    images: {
      orderBy: { sortOrder: "asc" as const },
      take: 1,
      select: { url: true },
    },
  };

  if (placeId) {
    const row = await prisma.place.findUnique({ where: { id: placeId }, select });
    if (row) {
      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        coverImageUrl: row.images[0]?.url ?? null,
      };
    }
  }

  if (placeSlug) {
    const row = await prisma.place.findFirst({
      where: { slug: placeSlug, status: "PUBLISHED" },
      select,
    });
    if (row) {
      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        coverImageUrl: row.images[0]?.url ?? null,
      };
    }
  }

  return null;
}

/**
 * Добавить место в план на дату (дедупликация по userId + placeId).
 */
/** Persist an offer as a dated catalog item, with idempotency across concurrent saves. */
export async function addOfferPlanItem(
  userId: string,
  offerId: string,
  date: string,
  options?: { visibility?: PlanVisibility },
): Promise<{ id: string }> {
  const offer = await prisma.offer.findFirst({
    where: { id: offerId, ...getPublicPublishedOfferWhere() },
    select: { id: true, title: true, coverImage: true },
  });
  if (!offer) throw new Error("Offer not found");
  const familyId = await familyIdForWrite(userId);
  const scope = await activePlanScopeFor(userId);

  // Serializable transactions make the read-before-create safe even when two
  // requests arrive simultaneously. A conflicting transaction retries and
  // observes the item inserted by the winner, rather than inserting a duplicate.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const existing = await tx.planItem.findFirst({
          where: { ...scope, offerId },
          select: { id: true, date: true, title: true, coverImageUrl: true },
        });
        if (existing) {
          // Idempotent retries must not contend on another identical UPDATE.
          if (existing.date === date && existing.title === offer.title &&
              existing.coverImageUrl === offer.coverImage) return { id: existing.id };
          return tx.planItem.update({
            where: { id: existing.id },
            data: { date, title: offer.title, coverImageUrl: offer.coverImage },
            select: { id: true },
          });
        }
        return tx.planItem.create({
          data: {
            userId,
            familyId,
            ...(options?.visibility ? { visibility: options.visibility } : {}),
            offerId,
            date,
            title: offer.title,
            coverImageUrl: offer.coverImage,
          },
          select: { id: true },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== "P2034" || attempt === 4) throw error;
      // Give a concurrent winner time to commit; total backoff is at most 300ms.
      // Ordinary saves add no wait or extra database calls.
      await new Promise<void>((resolve) => setTimeout(resolve, 20 * 2 ** attempt));
    }
  }
  throw new Error("offer_plan_conflict");
}

export async function addPlacePlanItem(
  userId: string,
  placeId: string,
  date: string,
  placeSlug?: string | null,
  options?: { title?: string | null; coverImageUrl?: string | null; visibility?: PlanVisibility },
): Promise<{ id: string }> {
  const resolved = await resolvePlaceForUserSave(placeId, placeSlug);
  if (!resolved) {
    throw new Error("Place not found");
  }

  const title = options?.title ?? resolved.title;
  const coverImageUrl = options?.coverImageUrl ?? resolved.coverImageUrl;

  const existing = await prisma.planItem.findFirst({
    where: { ...(await activePlanScopeFor(userId)), placeId: resolved.id },
    select: { id: true },
  });

  if (existing) {
    return prisma.planItem.update({
      where: { id: existing.id },
      data: {
        date,
        title,
        coverImageUrl,
        planPlaceSlug: resolved.slug,
        activityId: null,
        routeId: null,
        planRouteSlug: null,
      },
      select: { id: true },
    });
  }

  return prisma.planItem.create({
    data: {
      userId,
      familyId: await familyIdForWrite(userId),
      ...(options?.visibility ? { visibility: options.visibility } : {}),
      placeId: resolved.id,
      planPlaceSlug: resolved.slug,
      activityId: null,
      routeId: null,
      planRouteSlug: null,
      date,
      title,
      coverImageUrl,
    },
    select: { id: true },
  });
}

type ResolvedArticleForSave = {
  id: string;
  title: string;
  coverImageUrl: string | null;
};

async function resolveArticleForUserSave(articleId: string): Promise<ResolvedArticleForSave | null> {
  const row = await prisma.article.findUnique({
    where: { id: articleId },
    select: { id: true, title: true, heroImage: true },
  });
  if (!row) return null;
  return { id: row.id, title: row.title, coverImageUrl: row.heroImage };
}

/**
 * Добавить статью в план на дату (дедупликация по userId + articleId).
 */
export async function addArticlePlanItem(
  userId: string,
  articleId: string,
  date: string,
  options?: { title?: string | null; coverImageUrl?: string | null },
): Promise<{ id: string }> {
  const resolved = await resolveArticleForUserSave(articleId);
  if (!resolved) {
    throw new Error("Article not found");
  }

  const title = options?.title ?? resolved.title;
  const coverImageUrl = options?.coverImageUrl ?? resolved.coverImageUrl;

  const existing = await prisma.planItem.findFirst({
    where: { ...(await activePlanScopeFor(userId)), articleId: resolved.id },
    select: { id: true },
  });

  if (existing) {
    return prisma.planItem.update({
      where: { id: existing.id },
      data: {
        date,
        title,
        coverImageUrl,
        activityId: null,
        routeId: null,
        planRouteSlug: null,
        placeId: null,
        planPlaceSlug: null,
      },
      select: { id: true },
    });
  }

  return prisma.planItem.create({
    data: {
      userId,
      familyId: await familyIdForWrite(userId),
      articleId: resolved.id,
      activityId: null,
      routeId: null,
      planRouteSlug: null,
      placeId: null,
      planPlaceSlug: null,
      date,
      title,
      coverImageUrl,
    },
    select: { id: true },
  });
}

/**
 * Список plan-items по набору статей — один запрос, без N+1
 * (используется батч-статусом для карточек статей).
 */
export async function listArticlePlanItemsBatch(
  userId: string,
  articleIds: string[],
): Promise<Array<{ id: string; articleId: string | null; date: string | null; startsAt: Date | null }>> {
  if (articleIds.length === 0) return [];
  // Undated rows are kept on purpose: the batched save status must agree with
  // the single-item /api/save/status path (undated = "in plan" without a date).
  return prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), articleId: { in: articleIds } },
    select: { id: true, articleId: true, date: true, startsAt: true },
    orderBy: { date: "asc" },
  });
}

/**
 * Remove a plan item by ID
 */
export async function removePlanItem(
  userId: string,
  planItemId: string
): Promise<void> {
  await prisma.planItem.deleteMany({
    where: {
      id: planItemId,
      ...(await planScopeFor(userId)), // Security: ownership by family scope (legacy: userId)
    },
  });
}

/**
 * List plan items for a specific week
 */
export async function listPlanItemsByWeek(
  userId: string,
  weekStartDate: string
): Promise<PlanItemWithActivity[]> {
  const startDate = new Date(weekStartDate);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 6);
  const endDateStr = endDate.toISOString().split("T")[0];

  return (await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), date: { gte: weekStartDate, lte: endDateStr } },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: [{ date: "asc" }, { startsAt: "asc" }],
  })) as PlanItemWithActivity[];
}

/**
 * List ALL plan items for a user, grouped-ready (for /me/plan page)
 */
export async function listAllPlanItems(userId: string): Promise<PlanItemWithActivity[]> {
  return (await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), ...DATED },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: [{ date: "asc" }, { startsAt: "asc" }],
  })) as PlanItemWithActivity[];
}

/**
 * List plan items from a given date onwards (up to 90 days).
 * Used by the upcoming plan widget.
 */
export async function listUpcomingPlanItems(
  userId: string,
  from: string
): Promise<PlanItemWithActivity[]> {
  const fromDate = new Date(from);
  const toDate = new Date(fromDate);
  toDate.setDate(toDate.getDate() + 90);
  const toDateStr = toDate.toISOString().split("T")[0]!;

  return (await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), date: { gte: from, lte: toDateStr } },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: [{ date: "asc" }, { startsAt: "asc" }],
  })) as PlanItemWithActivity[];
}

/**
 * List plan items in a specific inclusive date range.
 * Used by lightweight summary endpoints/widgets.
 */
export async function listPlanItemsInRange(
  userId: string,
  from: string,
  to: string,
): Promise<PlanItemWithActivity[]> {
  return (await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), date: { gte: from, lte: to } },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: [{ date: "asc" }, { startsAt: "asc" }],
  })) as PlanItemWithActivity[];
}

/**
 * List all plan items for a user on a specific date
 */
export async function listPlanItemsByDate(
  userId: string,
  date: string
): Promise<PlanItemWithActivity[]> {
  return (await prisma.planItem.findMany({
    where: { ...(await activePlanScopeFor(userId)), date },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: { startsAt: "asc" },
  })) as PlanItemWithActivity[];
}

/** Active adults per family (leftAt = null). */
async function listActiveMembersByFamily(familyIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (familyIds.length === 0) return map;
  const rows = await prisma.familyMembership.findMany({
    where: { familyId: { in: familyIds }, leftAt: null },
    select: { familyId: true, userId: true },
  });
  for (const row of rows) map.set(row.familyId, [...(map.get(row.familyId) ?? []), row.userId]);
  return map;
}

/**
 * Reminder candidates. With family reads on, a FAMILY item is returned once per
 * active adult (the copy carries the RECIPIENT in `userId`), a PRIVATE item only
 * for its author; with reads off, one candidate per item for its author as before.
 */
export async function listPlanItemsDueForReminder(args: {
  windowStart: Date;
  windowEnd: Date;
}): Promise<PlanReminderCandidate[]> {
  // Legacy/catalog schedule allows at most a 3h user offset; bound its scan
  // independently of the four-week explicit reminder horizon.
  const fallbackWindowEnd = new Date(Math.min(args.windowEnd.getTime(), args.windowStart.getTime() + 4 * 60 * 60_000));
  const rows = (await prisma.planItem.findMany({
    where: {
      AND: [
        { OR: [
          { activityId: { not: null } },
          { source: { in: [PlanItemSource.MANUAL, PlanItemSource.TELEGRAM_FORWARD] }, reminderEnabled: true },
        ] },
      ],
      ...NOT_CANCELLED,
      ...DATED,
      OR: [
        { reminderAt: { gte: args.windowStart, lte: args.windowEnd } },
        { reminderAt: null, startsAt: { gte: args.windowStart, lte: fallbackWindowEnd } },
      ],
    },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: { startsAt: "asc" },
  })) as PlanReminderCandidate[];
  if (!familyReadsEnabled()) return rows;

  const withFamily = rows as Array<PlanReminderCandidate & { familyId?: string | null }>;
  const familyIds = [...new Set(withFamily.map((r) => r.familyId).filter((id): id is string => !!id))];
  return fanOutItemsToFamilyMembers(withFamily, await listActiveMembersByFamily(familyIds));
}

/**
 * Group plan items by date
 * Useful for rendering week view
 */
export function groupPlanItemsByDate(
  planItems: PlanItemWithActivity[]
): Record<string, PlanItemWithActivity[]> {
  return planItems.reduce((acc, item) => {
    if (!acc[item.date]) {
      acc[item.date] = [];
    }
    acc[item.date].push(item);
    return acc;
  }, {} as Record<string, PlanItemWithActivity[]>);
}

/**
 * Get the start of the current week (Monday)
 * Returns YYYY-MM-DD format
 */
export function getCurrentWeekStart(): string {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek; // Adjust to Monday
  
  const monday = new Date(today);
  monday.setDate(today.getDate() + diff);
  
  return monday.toISOString().split("T")[0];
}

/**
 * List plan items for tomorrow's digest — all users, all activities on a date.
 * Only returns items with an activityId (route-only items excluded).
 */
export async function listPlanItemsForTomorrowDigest(args: {
  date: string;
}): Promise<PlanTomorrowDigestCandidate[]> {
  return (await prisma.planItem.findMany({
    where: {
      date: args.date,
      activityId: { not: null },
      ...NOT_CANCELLED,
    },
    include: {
      activity: { select: planActivitySelect },
      article: { select: planArticleSelect },
      offer: { select: planOfferSelect },
    },
    orderBy: { startsAt: "asc" },
  })) as PlanTomorrowDigestCandidate[];
}

export async function listPlanItemsForUserDates(
  targets: Array<{ userId: string; date: string }>,
): Promise<PlanTomorrowDigestCandidate[]> {
  if (targets.length === 0) return [];

  if (!familyReadsEnabled()) {
    return enrichDigestRows((await prisma.planItem.findMany({
      where: {
        ...NOT_CANCELLED,
        OR: targets.map((target) => ({ userId: target.userId, date: target.date })),
      },
      include: digestRelations,
      orderBy: [{ userId: "asc" }, { startsAt: "asc" }, { createdAt: "asc" }],
    })) as PlanTomorrowDigestCandidate[]);
  }

  const memberships = await prisma.familyMembership.findMany({
    where: { userId: { in: [...new Set(targets.map((t) => t.userId))] }, leftAt: null },
    select: { userId: true, familyId: true },
  });
  const familyByUser = new Map(memberships.map((m) => [m.userId, m.familyId]));
  const familyTargets = targets.map((t) => ({ ...t, familyId: familyByUser.get(t.userId) ?? null }));

  const rows = (await prisma.planItem.findMany({
    where: {
      ...NOT_CANCELLED,
      OR: familyTargets.map((t) =>
        t.familyId
          ? { familyId: t.familyId, date: t.date, OR: [{ visibility: "FAMILY" as const }, { userId: t.userId }] }
          : { userId: t.userId, date: t.date },
      ),
    },
    include: digestRelations,
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
  })) as Array<PlanTomorrowDigestCandidate & { familyId?: string | null; visibility?: "PRIVATE" | "FAMILY" }>;
  return fanOutItemsToDigestTargets(await enrichDigestRows(rows), familyTargets);
}
