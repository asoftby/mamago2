import type { Prisma } from "@prisma/client";
import { partyOrderWindowProblem, resolvePartyOrderWindow } from "@/lib/offers/partyOrderWindow";
import { PartyApiError } from "./partyDraft.validation";
import { isPartySlotWindowEnabled } from "./partyPublicSlots";

/**
 * The submission follows the window shown in the public slot preview. The preview
 * exists only for offers with calendar resources, so other offers keep the platform rule.
 */
export async function assertPartyOrderWindow(
  db: Prisma.TransactionClient, offerId: string, eventStart: Date, now: Date,
): Promise<void> {
  if (!isPartySlotWindowEnabled()) return;
  const offer = await db.offer.findFirst({
    where: { id: offerId, bookingUnitOffers: { some: {} } },
    select: { offerBooking: { select: { leadTimeHours: true, horizonDays: true } } },
  });
  if (!offer) return;
  const window = resolvePartyOrderWindow(offer.offerBooking);
  const problem = partyOrderWindowProblem(eventStart, now, window);
  if (problem === "TOO_SOON") {
    throw new PartyApiError(422, `Исполнитель принимает заявки не позже чем за ${window.leadTimeHours} ч. до праздника. Выберите другую дату`);
  }
  if (problem === "TOO_FAR") {
    throw new PartyApiError(422, `Исполнитель принимает заявки не дальше чем на ${window.horizonDays} дней вперёд. Выберите другую дату`);
  }
}
