import { BookingKind, BookingStatus, PartyRequestStage } from "@prisma/client";
import prisma from "@/lib/prisma";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { canBusinessContactForBooking, directBookingLifecycleSelect } from "@/server/services/direct/directBusinessWritePolicy";
import { PartyApiError } from "./partyDraft.validation";

export type PartyClientContacts = { name: string | null; phone: string | null; address: string | null };

/**
 * Parent contacts for one confirmed party order of this business. Disclosed only
 * while the order is confirmed and not yet held; every disclosure is logged.
 */
export async function revealPartyContacts(params: {
  businessId: string;
  actorUserId: string;
  requestId: string;
}): Promise<PartyClientContacts> {
  const { businessId, actorUserId, requestId } = params;
  return prisma.$transaction(async (tx) => {
    const booking = await tx.bookingRequest.findFirst({
      where: { id: requestId, businessId, kind: BookingKind.PARTY },
      select: {
        ...directBookingLifecycleSelect,
        partyOrderItem: {
          select: { partyOrder: { select: {
            id: true, eventDate: true, timeTo: true, venueMode: true,
            contactName: true, contactPhone: true, venueAddress: true,
          } } },
        },
      },
    });
    const order = booking?.partyOrderItem?.partyOrder;
    if (!booking || !order) throw new PartyApiError(404, "Праздничная заявка не найдена");
    if (booking.status !== BookingStatus.CONFIRMED || booking.partyStage !== PartyRequestStage.CONFIRMED ||
        !canBusinessContactForBooking(booking, new Date())) {
      throw new PartyApiError(409, "Контакты доступны только по подтверждённому предстоящему заказу");
    }
    const address = order.venueMode === "HOME" || order.venueMode === "OUTDOOR" ? order.venueAddress : null;
    // The log records who saw which order's contacts, never the values themselves.
    await logAdminAudit({
      actorId: actorUserId, actorRole: "BUSINESS", action: "PARTY_CONTACTS_VIEWED",
      entityType: "PARTY_BOOKING_REQUEST", entityId: requestId,
      metadata: { businessId, partyOrderId: order.id, withAddress: Boolean(address) },
    }, tx);
    return { name: order.contactName, phone: order.contactPhone, address };
  });
}
