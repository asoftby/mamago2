import prisma from "@/lib/prisma";
import { LinkedEventParticipants } from "@/components/business/events/LinkedEventParticipants";
import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { normalizeBusinessEventListView } from "@/lib/business/eventListWhere";
import { EventsList } from "./EventsList";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import { getCurrentRequestRoutingContext } from "@/lib/routing/requestContext";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getBusinessEventsList } from "@/server/services/business/businessEventsList.service";

interface SearchParams {
  view?: "active" | "completed" | "archived" | "archive";
  /** Событие, чьих участников открыть сразу, и его сеанс. */
  participants?: string | string[];
  sessionId?: string | string[];
  date?: string | string[];
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const routing = await getCurrentRequestRoutingContext();
  const user = await getCurrentUser();

  if (!user) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "public",
        targetPath: "/login",
        ...routing,
      }),
    );
  }

  const business = await getMyBusiness(user.id);

  if (!business) {
    redirect(
      buildSurfaceRedirectDestination({
        targetSurface: "business",
        targetPath: "/onboarding",
        ...routing,
      }),
    );
  }

  const params = await searchParams;
  const view = normalizeBusinessEventListView(params.view);

  const one = (value?: string | string[]) => (typeof value === "string" && value ? value : undefined);
  const linkedId = one(params.participants);
  const [activitiesWithMetrics, linked] = await Promise.all([
    getBusinessEventsList({
      userId: user.id,
      businessId: business.id,
      view,
    }),
    // Только своё событие; чужая или удалённая ссылка просто показывает список.
    linkedId
      ? prisma.activity.findFirst({ where: { id: linkedId, businessId: business.id, type: "EVENT" }, select: { id: true, title: true } })
      : null,
  ]);

  return (
    <div className="space-y-6">
      <BusinessSectionHeader title="События" />

      <EventsList activities={activitiesWithMetrics} currentView={view} />
      {linked ? (
        <LinkedEventParticipants
          key={linked.id}
          activityId={linked.id}
          title={linked.title}
          sessionId={one(params.sessionId)}
          date={one(params.date)}
          closeHref={params.view ? `/business/events?view=${view}` : "/business/events"}
        />
      ) : null}
    </div>
  );
}
