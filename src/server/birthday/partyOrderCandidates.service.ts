import "server-only";
import { PartyCategory } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PartyApiError } from "./partyDraft.validation";
import { findAvailablePartyCandidates } from "./partyAvailableCandidates";

/**
 * Read-only matching scoped to an authenticated parent's existing party.
 * Never dispatches a request or changes the booking workflow.
 */
export async function findCandidatesForParty(
  ownerUserId: string,
  partyId: string,
  category: PartyCategory,
  additionalExcludedBusinessIds: readonly string[] = [],
  /** The service being replaced: a package anchor is searched among packages, not single services. */
  itemId?: string,
) {
  const party = await prisma.partyOrder.findFirst({
    where: { id: partyId, ownerUserId },
    select: {
      id: true, version: true, citySlug: true, eventDate: true, timeFrom: true, timeTo: true,
      childrenCount: true, adultsCount: true, childAge: true, budgetByn: true,
      items: { select: { id: true, businessId: true, category: true, role: true, parentItemId: true } },
    },
  });
  if (!party) throw new PartyApiError(404, "Праздник не найден");
  if (!party.eventDate || !party.timeFrom || !party.timeTo ||
      party.childrenCount === null || party.adultsCount === null)
    throw new PartyApiError(422, "Укажите дату, время и количество гостей");

  const packageAnchor = itemId !== undefined && party.items.some(item => item.id === itemId && item.role === "ANCHOR") &&
    party.items.some(item => item.parentItemId === itemId && item.role === "INCLUDED");
  // Exclude the already-selected businesses; never recommend the same company twice.
  const excludedBusinessIds = [...new Set([...additionalExcludedBusinessIds, ...party.items
    .map(item => item.businessId)
    .filter((id): id is string => Boolean(id))])];
  const candidates = await findAvailablePartyCandidates({
    citySlug: party.citySlug,
    category,
    date: party.eventDate.toISOString().slice(0, 10),
    timeFrom: party.timeFrom,
    timeTo: party.timeTo,
    childrenCount: party.childrenCount,
    adultsCount: party.adultsCount,
    childAge: party.childAge,
    budgetByn: party.budgetByn === null ? null : Number(party.budgetByn),
    excludedBusinessIds,
    packages: packageAnchor,
  });
  return { partyId: party.id, partyVersion: party.version, category, candidates, finalConfirmationRequired: true };
}
