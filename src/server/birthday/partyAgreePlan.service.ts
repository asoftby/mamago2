import "server-only";
import { PartyOrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PartyApiError } from "./partyDraft.validation";
import { partyPlanAgreeBlocker } from "./partyPlanStatus";

/**
 * Wave 3.3: the parent confirms the final plan once every requested service is
 * confirmed. The order becomes AGREED; nothing is sent, booked or charged.
 * Requests are locked before the order, like acceptance, confirmation and expiry,
 * so a late refusal cannot slip between the check and the update.
 */
export async function agreePartyPlan(ownerUserId: string, partyId: string, expectedVersion: number) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT br."id" FROM "BookingRequest" br
      JOIN "PartyOrderItem" poi ON poi."id" = br."partyOrderItemId"
      WHERE poi."partyOrderId" = ${partyId} AND br."kind" = 'PARTY'
      ORDER BY br."id" FOR UPDATE OF br`;
    await tx.$queryRaw`SELECT "id" FROM "PartyOrder" WHERE "id" = ${partyId} FOR UPDATE`;
    const order = await tx.partyOrder.findFirst({
      where: { id: partyId, ownerUserId },
      select: { id: true, status: true, version: true, items: { select: { role: true, status: true } } },
    });
    if (!order) throw new PartyApiError(404, "Праздник не найден");
    if (order.status === PartyOrderStatus.AGREED) {
      return { partyId, agreed: true, alreadyAgreed: true, version: order.version };
    }
    if (order.version !== expectedVersion) {
      throw new PartyApiError(409, "Праздник изменился. Обновите страницу");
    }
    const blocker = partyPlanAgreeBlocker(order);
    if (blocker) throw new PartyApiError(409, blocker);
    const updated = await tx.partyOrder.updateMany({
      where: { id: partyId, ownerUserId, version: expectedVersion, status: PartyOrderStatus.ANCHOR_CONFIRMED },
      data: { status: PartyOrderStatus.AGREED, version: { increment: 1 } },
    });
    if (updated.count !== 1) throw new PartyApiError(409, "Праздник изменился. Обновите страницу");
    return { partyId, agreed: true, alreadyAgreed: false, version: expectedVersion + 1 };
  });
}
