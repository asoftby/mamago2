import { getPublicPublishedOfferWhere } from "@/server/public/publicContentVisibility";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getActivityCityIdForAnalytics } from "@/lib/analytics/activityCity";
import { getSessionRowIdFromCookies } from "@/lib/analytics/getSessionRowId";
import {
  trackUserEvent,
  trackFirstOccurrenceEvent,
} from "@/server/services/analytics/AnalyticsEventService";
import {
  addPlacePlanItem,
  addOfferPlanItem,
  addPlanItem,
  addRoutePlanItem,
  removePlanItem,
} from "@/server/services/plan.service";
import { prisma } from "@/lib/prisma";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { resolvePlanActivityOccurrence } from "@/server/services/planOccurrence.service";
import { validateFamilyCalendarRange } from "@/server/services/manualPlanEntry.service";
import {
  buildSubjectsSnapshot,
  findMostRecentSubjectsSnapshot,
  recordPlanAudienceSnapshot,
} from "@/lib/decision/subjects";
import { saveHomeEventPlan } from "@/server/services/recommendations/familyPicks/homePlanAdd";
import { parseSafeOpaqueId, readOptionalSafeOpaqueId } from "@/lib/decision/identifiers";
import { planScopeFor } from "@/server/family/familyAccess";
import { familyReadsEnabled } from "@/server/family/familyScope";
import type { PlanVisibility } from "@prisma/client";

function planningTimingForDate(dateKey: string): "same_day" | "weekend" | "advance" {
  if (dateKey === getLocalDateKey()) return "same_day";

  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
  return weekday === 0 || weekday === 6 ? "weekend" : "advance";
}

function planDateAnalyticsMeta(dateKey: string) {
  return {
    dateFrom: dateKey,
    dateTo: dateKey,
    planningTiming: planningTimingForDate(dateKey),
  } as const;
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const {
      activityId,
      offerId,
      routeId,
      planRouteSlug,
      placeId,
      planPlaceSlug,
      articleId,
      date,
      startsAt,
      activitySessionId,
      title,
      coverImageUrl,
      selectedPersonaIds,
      planAddSource,
      anonymousId,
      recommendationExposureId,
      visibility: visibilityRaw,
      keepExisting,
    } = body as {
      activityId?: string;
      offerId?: string;
      routeId?: string;
      planRouteSlug?: string;
      placeId?: string;
      planPlaceSlug?: string;
      articleId?: string;
      date?: string;
      startsAt?: string;
      /** ActivitySession.id — used to derive startsAt; validated server-side */
      activitySessionId?: string | null;
      title?: string;
      coverImageUrl?: string;
      selectedPersonaIds?: unknown;
      planAddSource?: unknown;
      /** Guest product identity — lets a guest-generated recommendation still
       * be verifiably attributed after the visitor registers and saves it.
       * Never trusted for ownership by itself; verifyRecommendationAttribution
       * re-checks it server-side. */
      anonymousId?: unknown;
      recommendationExposureId?: unknown;
      /** Family Core M4c: audience of a NEW item. Honored only with FAMILY_CORE_READS. */
      visibility?: unknown;
      /**
       * Automatic add (a tap on an outside ticket / registration link): add the
       * event only when it is not in the plan yet; never move an existing item.
       */
      keepExisting?: unknown;
    };

    // Family Core M4c: "PRIVATE" | "FAMILY"; anything else (or flag off) = default.
    const visibility: PlanVisibility | undefined =
      familyReadsEnabled() && (visibilityRaw === "PRIVATE" || visibilityRaw === "FAMILY")
        ? visibilityRaw
        : undefined;

    const isHomePlanSource = planAddSource === "home-family-picks";
    // Invalid Home attribution must never block saving the plan or fall back to another surface.
    const anonymousIdParsed = isHomePlanSource ? { ok: true as const, value: null } : readOptionalSafeOpaqueId(anonymousId);
    const exposureIdParsed = isHomePlanSource ? { ok: true as const, value: parseSafeOpaqueId(recommendationExposureId) } : readOptionalSafeOpaqueId(recommendationExposureId);
    if (!anonymousIdParsed.ok || !exposureIdParsed.ok) {
      return NextResponse.json({ error: "invalid_identifier" }, { status: 400 });
    }
    const validAnonymousId = anonymousIdParsed.value;
    const validRecommendationExposureId = exposureIdParsed.value;

    // Articles have no date semantics — they can only be saved as an idea
    // (see /api/save/idea). Reject before the generic validation below so a
    // direct API call can't create a dated PlanItem for an article.
    if (articleId) {
      return NextResponse.json(
        { error: "articles cannot be saved to a specific date; use /api/save/idea" },
        { status: 400 },
      );
    }

    if (!date) {
      return NextResponse.json({ error: "date is required" }, { status: 400 });
    }

    if (!activityId && !offerId && !routeId && !placeId) {
      return NextResponse.json(
        { error: "activityId, offerId, routeId or placeId is required" },
        { status: 400 },
      );
    }

    // Offers must never create rows with an invalid calendar date.
    // Leave the existing activity/place/route validation contracts unchanged.
    if (offerId || isHomePlanSource) {
      try {
        validateFamilyCalendarRange(date, date);
      } catch {
        return NextResponse.json({ error: "invalid_date" }, { status: 400 });
      }
    }

    const planDateMeta = planDateAnalyticsMeta(date);
    const personaIds = Array.isArray(selectedPersonaIds)
      ? selectedPersonaIds.filter((x): x is string => typeof x === "string")
      : [];
    const subjects =
      personaIds.length > 0
        ? await buildSubjectsSnapshot({ userId: user.id, personaIds, targetDate: date })
        : [];
    const subjectsMeta =
      subjects.length > 0
        ? { subjects, decisionContextVersion: 1 as const, selectedPersonaIds: personaIds }
        : {};
    let planItem;
    let homeAttributionStatus: "recorded" | "unattributed" | "unavailable" | "existing" | undefined;

    if (offerId) {
      const visibleOffer = await prisma.offer.findFirst({
        where: {
          id: offerId!,
          ...getPublicPublishedOfferWhere(),
        },
        select: { id: true },
      });
      if (!visibleOffer) {
        return NextResponse.json(
          { error: "Not found" },
          { status: 404 },
        );
      }
    }

    if (offerId) {
      planItem = await addOfferPlanItem(user.id, offerId, date, { visibility });
    } else if (placeId) {
      planItem = await addPlacePlanItem(user.id, placeId, date, planPlaceSlug ?? null, {
        title: title ?? null,
        coverImageUrl: coverImageUrl ?? null,
        visibility,
      });

      const place = await prisma.place.findUnique({
        where: { id: placeId },
        select: { cityId: true },
      });
      const sessionRowId = await getSessionRowIdFromCookies();
      void trackUserEvent({
        userId: user.id,
        sessionId: sessionRowId,
        anonymousId: validAnonymousId,
        eventType: "PLAN_ADD",
        planVisibility: visibility,
        entityType: "PLACE",
        entityId: placeId,
        vertical: "CITY",
        cityId: place?.cityId ?? null,
        meta: {
          source: "detail",
          section: "places",
          targetAction: "plan",
          planItemId: planItem.id,
          ...planDateMeta,
          ...subjectsMeta,
        },
      });
    } else if (routeId) {
      planItem = await addRoutePlanItem(
        user.id,
        routeId,
        date,
        planRouteSlug ?? null,
        { title: title ?? null, coverImageUrl: coverImageUrl ?? null, visibility },
      );
      const sessionRowId = await getSessionRowIdFromCookies();
      void trackUserEvent({
        userId: user.id,
        sessionId: sessionRowId,
        anonymousId: validAnonymousId,
        eventType: "PLAN_ADD",
        planVisibility: visibility,
        entityType: "ROUTE",
        entityId: routeId,
        vertical: "CITY",
        cityId: null,
        meta: {
          source: "detail",
          section: "routes",
          targetAction: "plan",
          planItemId: planItem.id,
          ...planDateMeta,
          ...subjectsMeta,
        },
      });
    } else if (activityId) {
      if (keepExisting === true) {
        try {
          validateFamilyCalendarRange(date, date);
        } catch {
          return NextResponse.json({ error: "invalid_date" }, { status: 400 });
        }
        const occurrence = await resolvePlanActivityOccurrence({ userId: user.id, activityId, date });
        if (occurrence.kind !== "create") {
          return NextResponse.json({ success: true, kept: true, planItem: { id: occurrence.planItemId, created: false } });
        }
      }
      let resolvedStartsAt: Date | undefined = startsAt ? new Date(startsAt) : undefined;

      if (
        typeof activitySessionId === "string" &&
        activitySessionId.length > 0 &&
        activitySessionId.length < 64
      ) {
        const session = await prisma.activitySession.findUnique({
          where: { id: activitySessionId },
          select: { activityId: true, startsAt: true },
        });
        if (
          session &&
          session.activityId === activityId &&
          getLocalDateKey(session.startsAt) === date
        ) {
          resolvedStartsAt = session.startsAt;
        }
      }

      if (isHomePlanSource) {
        const saved = await saveHomeEventPlan({ userId: user.id, activityId, date,
          startsAt: resolvedStartsAt, title: title ?? undefined,
          coverImageUrl: coverImageUrl ?? undefined, visibility,
          exposureId: validRecommendationExposureId,
          sessionId: await getSessionRowIdFromCookies(),
          cityId: await getActivityCityIdForAnalytics(activityId),
          dateMeta: planDateMeta, subjectsMeta });
        planItem = saved.planItem;
        homeAttributionStatus = saved.attributionStatus;
      } else {
        planItem = await addPlanItem(user.id, activityId, date, resolvedStartsAt,
          title ?? undefined, coverImageUrl ?? undefined, visibility);
      }

      if (planItem.created) {
        if (!isHomePlanSource) {
          const cityId = await getActivityCityIdForAnalytics(activityId);
          const sessionRowId = await getSessionRowIdFromCookies();
          const sourceTag =
            planAddSource === "recommendation"
              ? ("recommendation" as const)
              : planAddSource === "idea"
                ? ("plan" as const)
                : ("detail" as const);
          void trackUserEvent({
            userId: user.id,
            sessionId: sessionRowId,
            anonymousId: validAnonymousId,
            eventType: "PLAN_ADD",
            planVisibility: visibility,
            entityType: "EVENT",
            entityId: activityId,
            vertical: "CITY",
            cityId,
            meta: {
              source: sourceTag,
              section: "afisha",
              targetAction: "plan",
              planItemId: planItem.id,
              ...planDateMeta,
              ...(planAddSource === "recommendation" || planAddSource === "idea"
                ? { planAddSource }
                : {}),
              ...(sourceTag === "recommendation" && validRecommendationExposureId
                ? { recommendationExposureId: validRecommendationExposureId }
                : {}),
              ...subjectsMeta,
            },
          });
          if (sourceTag === "recommendation") {
            void trackFirstOccurrenceEvent({
              userId: user.id,
              sessionId: sessionRowId,
              eventType: "FIRST_PERSONALIZED_PLAN_ADD",
              meta: { recommendationSurface: "my_plan" },
            });
          }
        }
      } else {
        if (isHomePlanSource) homeAttributionStatus = "existing";
        // Existing PlanItem re-saved (same date with a new audience, or moved
        // to another date): no new plan-add happened, but the CURRENT audience
        // must still be recorded so a later remove can never fall back to a
        // stale one. Separate event type — not a second positive signal.
        void recordPlanAudienceSnapshot({
          userId: user.id,
          sessionId: await getSessionRowIdFromCookies(),
          anonymousId: validAnonymousId,
          entityType: "EVENT",
          entityId: activityId,
          cityId: await getActivityCityIdForAnalytics(activityId),
          planItemId: planItem.id,
          date,
          subjects,
        });
      }
    }

    return NextResponse.json({ success: true, planItem, ...(homeAttributionStatus ? { homeAttributionStatus } : {}) });
  } catch (error) {
    console.error("Add plan item error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const planItemId = searchParams.get("planItemId");

    if (!planItemId) {
      return NextResponse.json(
        { error: "planItemId is required" },
        { status: 400 },
      );
    }

    const existing = await prisma.planItem.findFirst({
      where: { id: planItemId, ...(await planScopeFor(user.id)) },
      select: {
        activityId: true, offerId: true, placeId: true, routeId: true, date: true,
        startsAt: true, visibility: true, title: true, coverImageUrl: true,
        planRouteSlug: true, planPlaceSlug: true,
      },
    });

    await removePlanItem(user.id, planItemId);

    if (existing) {
      const sessionRowId = await getSessionRowIdFromCookies();
      const removeDateMeta = existing.date ? planDateAnalyticsMeta(existing.date) : {};

      if (existing.activityId) {
        const cityId = await getActivityCityIdForAnalytics(existing.activityId);
        const subjects = existing.date
          ? await findMostRecentSubjectsSnapshot({
              userId: user.id,
              entityType: "EVENT",
              entityId: existing.activityId,
              planItemId,
              currentDate: existing.date,
            })
          : [];
        void trackUserEvent({
          userId: user.id,
          sessionId: sessionRowId,
          eventType: "PLAN_REMOVE",
          entityType: "EVENT",
          entityId: existing.activityId,
          vertical: "CITY",
          cityId,
          meta: {
            section: "afisha",
            targetAction: "plan",
            ...removeDateMeta,
            ...(subjects.length > 0 ? { subjects, decisionContextVersion: 1 } : {}),
          },
        });
      } else if (existing.placeId) {
        const place = await prisma.place.findUnique({
          where: { id: existing.placeId },
          select: { cityId: true },
        });
        const subjects = existing.date
          ? await findMostRecentSubjectsSnapshot({
              userId: user.id,
              entityType: "PLACE",
              entityId: existing.placeId,
              planItemId,
              currentDate: existing.date,
            })
          : [];
        void trackUserEvent({
          userId: user.id,
          sessionId: sessionRowId,
          eventType: "PLAN_REMOVE",
          entityType: "PLACE",
          entityId: existing.placeId,
          vertical: "CITY",
          cityId: place?.cityId ?? null,
          meta: {
            section: "places",
            targetAction: "plan",
            ...removeDateMeta,
            ...(subjects.length > 0 ? { subjects, decisionContextVersion: 1 } : {}),
          },
        });
      } else if (existing.routeId) {
        const subjects = existing.date
          ? await findMostRecentSubjectsSnapshot({
              userId: user.id,
              entityType: "ROUTE",
              entityId: existing.routeId,
              planItemId,
              currentDate: existing.date,
            })
          : [];
        void trackUserEvent({
          userId: user.id,
          sessionId: sessionRowId,
          eventType: "PLAN_REMOVE",
          entityType: "ROUTE",
          entityId: existing.routeId,
          vertical: "CITY",
          cityId: null,
          meta: {
            section: "routes",
            targetAction: "plan",
            ...removeDateMeta,
            ...(subjects.length > 0 ? { subjects, decisionContextVersion: 1 } : {}),
          },
        });
      }
    }

    // Для «Вернуть»: тело повторного POST с той же датой, временем и аудиторией.
    const restore = existing?.date && (existing.activityId || existing.offerId || existing.placeId || existing.routeId)
      ? Object.fromEntries(Object.entries(existing).filter(([, value]) => value != null))
      : null;

    return NextResponse.json({ success: true, restore });
  } catch (error) {
    console.error("Remove plan item error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
