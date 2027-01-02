import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { PlanPageClient } from "./PlanPageClient";
import { GuestPlan } from "./GuestPlan";
import {
  listPendingExperienceCandidates,
  listRecentExperienceSummaries,
} from "@/server/services/experience/experience.service";
import { childScopeFor, activeFamilyUserIds } from "@/server/family/familyAccess";
import { familyReadsEnabled } from "@/server/family/familyScope";
import { loadFamilyCalendarRange } from "@/server/services/familyCalendar.service";
import { resolvePlanOwner } from "@/server/services/planOwner";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { calendarWeekRange, resolveCalendarDateParam } from "@/features/my-plan/lib/familyCalendarNavigation";
import { SELF_LABEL } from "@/lib/family/selfLabel";

export default async function PlanPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) return <GuestPlan />;

  const params = await searchParams;
  const selectedDate = resolveCalendarDateParam(params?.date, getLocalDateKey());
  const { from: initialFrom, to: initialTo } = calendarWeekRange(selectedDate);
  const calendar = await loadFamilyCalendarRange({
    owner: await resolvePlanOwner(user.id),
    from: initialFrom,
    to: initialTo,
  });
  const adultIds = familyReadsEnabled() ? await activeFamilyUserIds(user.id) : [user.id];
  const familyView = adultIds.length > 1 ? { currentUserId: user.id, adultsCount: adultIds.length } : null;
  const familyAdultUsers = await prisma.user.findMany({ where: { id: { in: adultIds } }, select: { id: true, displayName: true, avatarUrl: true } });
  const [experienceCandidates, recentExperiences] = await Promise.all([
    listPendingExperienceCandidates({ userId: user.id, lookbackDays: 14, take: 3 }),
    listRecentExperienceSummaries({ userId: user.id, take: 3 }),
  ]);

  // Load children for family recommendations
  const children = await prisma.child.findMany({
    where: await childScopeFor(user.id),
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  return (
    <PlanPageClient
      initialItems={calendar.items}
      currentUserId={user.id}
      initialSelectedDate={selectedDate}
      initialRange={{ from: initialFrom, to: initialTo }}
      familyChildren={children.map((child) => ({ id: child.id, name: child.name?.trim() || "Ребёнок" }))}
      accountDisplayName={user.displayName?.trim() || null}
      familyView={familyView}
      familyAdults={familyAdultUsers.map((adult) => ({ id: adult.id, name: adult.id === user.id ? SELF_LABEL : adult.displayName?.trim() || "Взрослый", avatarUrl: adult.avatarUrl }))}
      scenarioStatusByDate={calendar.scenarioStatusByDate}
      experienceCandidates={experienceCandidates.map((candidate) => ({
        ...candidate,
        plannedStartsAt: candidate.plannedStartsAt?.toISOString() ?? null,
      }))}
      recentExperiences={recentExperiences}
      feedbackV1Enabled={process.env.FEEDBACK_V1_WRITE_ENABLED === "1"}
    />
  );
}
