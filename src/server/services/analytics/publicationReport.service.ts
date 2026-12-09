import prisma from "@/lib/prisma";
import { getPublicationAnalyticsDetail } from "./analyticsContentPerformance.service";
import { resolveInternalTrafficExclusion } from "./canonicalAudience";
import { getBusinessPublicationDailyMetrics } from "../business/businessPublicationDailyMetrics";
import { getBusinessPublicationBookingCounts } from "../business/businessPublicationBookings";
import { emptyPublicationBookingCounts } from "@/lib/business/publicationBookingCounts";

export type ReportEntityType = "EVENT" | "OFFER" | "PLACE";

/** Only call after authorization and existence checks. No role-specific metric formulas. */
export async function getPublicationReport(params: {
  entityType: ReportEntityType;
  entityId: string;
  businessId: string | null;
  range: { start: Date; end: Date };
}) {
  const { entityType, entityId, businessId, range } = params;
  const exclusion = await resolveInternalTrafficExclusion(prisma, range.start, range.end);
  const [detail, daily, bookings] = await Promise.all([
    getPublicationAnalyticsDetail({ entityType, entityId, filters: { dateRange: "7d", city: "" }, rangeOverride: range, exclusion }),
    getBusinessPublicationDailyMetrics(entityType, entityId, range, exclusion),
    businessId ? getBusinessPublicationBookingCounts({ businessId, publications: [{ entityType, entityId }], range }) : null,
  ]);
  return { ...detail, daily, bookings: bookings?.get(`${entityType}:${entityId}`) ?? emptyPublicationBookingCounts() };
}

/** Staff reports use the actual publication owner, not the logged-in staff member. */
export async function resolveReportPublication(entityType: ReportEntityType, entityId: string) {
  let businessId: string | null;
  let ownerUserId: string | null;
  if (entityType === "EVENT") {
    const row = await prisma.activity.findFirst({ where: { id: entityId, type: "EVENT" }, select: { businessId: true, ownerUserId: true } });
    if (!row) return prisma.deletedEventPublication.findUnique({where:{id:entityId},select:{businessId:true}});
    ({ businessId, ownerUserId } = row);
  } else {
    const select = { ownerBusinessId: true, createdByUserId: true } as const;
    const row = entityType === "PLACE"
      ? await prisma.place.findUnique({ where: { id: entityId }, select })
      : (await prisma.offer.findUnique({ where: { id: entityId }, select: { place: { select } } }))?.place;
    if (!row) return null;
    businessId = row.ownerBusinessId;
    ownerUserId = row.createdByUserId;
  }
  if (!businessId && ownerUserId) {
    const member = await prisma.businessMember.findFirst({
      where: { userId: ownerUserId, isActive: true, role: { in: ["OWNER", "MANAGER"] } },
      orderBy: { createdAt: "asc" },
      select: { businessId: true },
    });
    businessId = member?.businessId ?? null;
  }
  return { businessId };
}
