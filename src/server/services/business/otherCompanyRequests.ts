import "server-only";
import { BookingKind, BookingStatus, PartyRequestStage, QuoteStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * «Клиент ждёт» (bookingBucket: ACTION_REQUIRED + CUSTOMER_WAITING) в виде условия запроса.
 * Для чужих компаний нужен только счётчик, полный обход истории инбокса здесь лишний.
 */
function customerWaitingWhere(now: Date): Prisma.BookingRequestWhereInput {
  const today = new Date(now.toISOString().slice(0, 10));
  return {
    status: BookingStatus.NEW,
    OR: [
      { kind: BookingKind.STANDARD },
      {
        kind: BookingKind.PARTY,
        partyStage: { in: [PartyRequestStage.SENT, PartyRequestStage.AWAITING_RECONFIRM] },
        OR: [{ responseDueAt: null }, { responseDueAt: { gt: now } }],
      },
      {
        // Срок предложения истёк: бизнесу нужно продлить или закрыть.
        kind: BookingKind.PARTY,
        partyStage: PartyRequestStage.QUOTED,
        partyQuotes: { none: { status: QuoteStatus.ACTIVE, validUntil: { gt: now } } },
        OR: [{ requestedDate: null }, { requestedDate: { gte: today } }],
      },
    ],
  };
}

/** Сколько заявок ждёт ответа в каждой из компаний; компании без заявок не возвращаются. */
export async function countWaitingRequestsByBusiness(
  businessIds: string[],
  now = new Date(),
): Promise<Record<string, number>> {
  if (businessIds.length === 0) return {};
  const groups = await prisma.bookingRequest.groupBy({
    by: ["businessId"],
    where: { businessId: { in: businessIds }, ...customerWaitingWhere(now) },
    _count: { _all: true },
  });
  return Object.fromEntries(groups.flatMap((group) =>
    group.businessId ? [[group.businessId, group._count._all]] : []));
}
