import "server-only";
import prisma from "@/lib/prisma";
import { buildPartyPlan, type PartyPlan } from "./partyPlan";

/** Statuses for which the plan page is meaningful: the main service is confirmed. */
export const PARTY_PLAN_STATUSES = ["ANCHOR_CONFIRMED", "AGREED", "CHANGE_PENDING", "COMPLETED"] as const;

/** One owner-scoped query; performer contacts are read only for confirmed services. */
export async function loadPartyPlan(ownerUserId: string, partyId: string): Promise<(PartyPlan & { status: string }) | null> {
  const order = await prisma.partyOrder.findFirst({
    where: { id: partyId, ownerUserId },
    select: {
      status: true, childName: true, childAge: true, venueMode: true, eventDate: true,
      timeFrom: true, timeTo: true, childrenCount: true, adultsCount: true,
      items: {
        orderBy: { position: "asc" },
        select: {
          role: true, status: true, category: true, position: true, note: true, prepaidAt: true,
          serviceStart: true, serviceEnd: true, packageComponentSnapshot: true,
          offer: { select: { title: true, bookingPhone: true, contactPhone: true,
            place: { select: { title: true, phone: true } } } },
          confirmedBooking: { select: { partyQuotes: {
            where: { status: "ACCEPTED" }, orderBy: { version: "desc" }, take: 1, select: { priceByn: true },
          } } },
        },
      },
    },
  });
  if (!order || !(PARTY_PLAN_STATUSES as readonly string[]).includes(order.status)) return null;
  const plan = buildPartyPlan({
    ...order,
    items: order.items.map(item => {
      const snapshot = item.packageComponentSnapshot;
      const packageTitle = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot) &&
        typeof snapshot.title === "string" ? snapshot.title : null;
      return {
        ...item,
        packageTitle,
        // Contacts only after the performer confirmed this service.
        offer: item.offer && item.status === "CONFIRMED" ? item.offer
          : item.offer ? { ...item.offer, bookingPhone: null, contactPhone: null,
            place: item.offer.place ? { ...item.offer.place, phone: null } : null } : null,
        confirmedPriceByn: item.confirmedBooking?.partyQuotes[0]?.priceByn?.toString() ?? null,
      };
    }),
  });
  return { ...plan, status: order.status };
}
