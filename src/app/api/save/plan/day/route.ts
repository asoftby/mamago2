/**
 * GET /api/save/plan/day?date=YYYY-MM-DD
 * Returns plan items for a specific date (for smart scheduling)
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { listPlanItemsByDate } from "@/server/services/plan.service";
import { resolveEventCardCta } from "@/lib/event/eventCardCta";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { resolveMyPlanItemEffectiveTime } from "@/features/my-plan/lib/scenarioProjection";
import { getPlanBookingStates } from "@/server/family/planBooking.service";
import { loadBookableEventCardIds } from "@/server/discovery/eventCardBookingAvailability";
import { isPublicActivityDetailVisible } from "@/server/public/publicContentVisibility";
import { listExternalParticipationStates } from "@/server/services/planExternalParticipation.service";
import { externalParticipationKind, projectExternalParticipation, externalRequiresSession } from "@/features/my-plan/lib/externalParticipation";
import { getDayScenario, listScenarioItemOverrides, matchesScenarioPlanFingerprint, listActivitySessionsForPlanItems } from "@/server/services/dayScenario.service";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const date = new URL(req.url).searchParams.get("date");
  if (!date) return NextResponse.json({ error: "date required" }, { status: 400 });

  const items = await listPlanItemsByDate(user.id, date);

  // Reuses this same per-date fetch (no extra round trip) so every My Plan
  // surface — full page and overlay alike — can show the same Scenario CTA
  // state (Task 7 "single converged entry point" requirement).
  const now = new Date();
  const activities = items.flatMap(item =>
    item.date >= getLocalDateKey(now) && item.activity?.type === "EVENT" && isPublicActivityDetailVisible(item.activity)
      ? [item.activity] : [],
  );
  const [scenario, sessions, bookings, bookable, externalStates] = await Promise.all([
    getDayScenario(user.id, date),
    listActivitySessionsForPlanItems(items.filter(item => item.activityId && (!item.startsAt || externalParticipationKind(item.activity?.scheduleJson)))),
    getPlanBookingStates(user.id, items.map(item => item.id)),
    loadBookableEventCardIds(activities, now),
    listExternalParticipationStates(items.filter(item => item.activity?.type === "EVENT" && externalParticipationKind(item.activity.scheduleJson)).map(item => item.id)),
  ]);
  const overrides = scenario ? await listScenarioItemOverrides(scenario.id) : new Map<string, Date>();
  const scenarioStatus = scenario
    ? matchesScenarioPlanFingerprint(scenario.planFingerprint, items, overrides, scenario.acceptedConflictKeys)
      ? "ready"
      : "changed"
    : null;

  const projected = items.map(item => {
    const starts = sessions.get(`${item.activityId}|${item.date}`) ?? [];
    const eventPublic = Boolean(item.activity && isPublicActivityDetailVisible(item.activity));
    return {
      ...item,
      effectiveStartsAt: resolveMyPlanItemEffectiveTime(
        { startsAt: item.startsAt, sessions: starts.map(startsAt => ({ startsAt })) },
        overrides.get(item.id) ?? null,
      ),
      eventSessionCount: starts.length,
      externalParticipation: eventPublic && item.activity?.type === "EVENT" ? projectExternalParticipation({
        activityId: item.activityId, kind: externalParticipationKind(item.activity.scheduleJson), date: item.date, selected: item.startsAt,
        sessions: starts, requiresSession: externalRequiresSession(item.activity.scheduleMode), stored: externalStates.get(item.id),
      }) : null,
      booking: bookings.get(item.id) ?? null,
      eventPublic,
      eventCta: eventPublic && item.activity?.type === "EVENT"
        ? resolveEventCardCta({ ...item.activity, hasBookableSlot: bookable.has(item.activity.id) }, now)
        : null,
    };
  });
  return NextResponse.json({ items: projected, scenarioStatus });
}
