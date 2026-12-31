import "server-only";
import prisma from "@/lib/prisma";
import { PARTY_PREVIEW_BATCH_SIZE, type PartyAvailability } from "@/lib/birthday/partyAvailability";
import { minskBookingWindow, isWithinSchedule } from "./partyConfirmationAvailability";
import { overlapsBookingWindow } from "./partyAvailabilityPreview.logic";

type PreviewSlot = {
  date: string; timeFrom: string; timeTo: string; childrenCount: number; adultsCount: number;
};

/** Informational only. Final booking always locks and rechecks in lockAvailablePartyUnit. */
export async function previewPartyOfferAvailability(input: PreviewSlot & { offerId: string }) {
  const availability = await previewPartyOffersAvailability({ ...input, offerIds: [input.offerId] });
  return { availability: availability[input.offerId] ?? "UNKNOWN" };
}

/** A bounded group of visible cards: at most five queries total, independent of offer or unit count. */
export async function previewPartyOffersAvailability(input: PreviewSlot & { offerIds: string[] }): Promise<Record<string, PartyAvailability>> {
  if (input.offerIds.length < 1 || input.offerIds.length > PARTY_PREVIEW_BATCH_SIZE) {
    throw new RangeError("Invalid availability batch size");
  }
  const offerIds = [...new Set(input.offerIds)];
  const result = Object.fromEntries(offerIds.map(id => [id, "UNKNOWN" as PartyAvailability]));
  const date = new Date(input.date + "T00:00:00.000Z");
  const offers = await prisma.offer.findMany({
    where: { id: { in: offerIds }, status: "PUBLISHED" },
    select: { id: true, place: { select: { ownerBusinessId: true } } },
  });
  // Each mapping must belong to the owner of that specific offer (not an owner of a different offer in the batch).
  const conditions = offers.flatMap(offer => {
    const businessId = offer.place?.ownerBusinessId;
    return businessId ? [{ offerId: offer.id, bookingUnit: { businessId } }] : [];
  });
  if (!conditions.length) return result;
  const mapped = await prisma.bookingUnitOffer.findMany({
    where: { OR: conditions },
    select: { offerId: true, bookingUnit: { select: {
      id: true, status: true, timezone: true, capacity: true,
      prepMinutes: true, cleanupMinutes: true, minDurationMinutes: true,
      rules: { select: { weekday: true, startMinutes: true, endMinutes: true } },
    } } },
  });
  const now = new Date();
  const eligible = [];
  for (const { offerId, bookingUnit: unit } of mapped) {
    result[offerId] = "UNAVAILABLE";
    if (unit.status !== "ACTIVE" || unit.timezone !== "Europe/Minsk" ||
      (unit.capacity !== null && input.childrenCount + input.adultsCount > unit.capacity)) continue;
    const window = minskBookingWindow(date, input.timeFrom, input.timeTo, unit.prepMinutes, unit.cleanupMinutes);
    if (window.serviceStart <= now ||
      (unit.minDurationMinutes !== null &&
        (window.serviceEnd.getTime() - window.serviceStart.getTime()) / 60000 < unit.minDurationMinutes)) continue;
    eligible.push({ offerId, unit, window });
  }
  if (!eligible.length) return result;

  const ids = [...new Set(eligible.map(({ unit }) => unit.id))];
  const blockStart = new Date(Math.min(...eligible.map(({ window }) => window.blockStart.getTime())));
  const blockEnd = new Date(Math.max(...eligible.map(({ window }) => window.blockEnd.getTime())));
  const [exceptions, blocks, allocations] = await Promise.all([
    prisma.availabilityException.findMany({
      where: { bookingUnitId: { in: ids }, date },
      select: { bookingUnitId: true, kind: true, startMinutes: true, endMinutes: true },
    }),
    prisma.calendarBlock.findMany({
      where: { bookingUnitId: { in: ids }, blockStart: { lt: blockEnd }, blockEnd: { gt: blockStart } },
      select: { bookingUnitId: true, blockStart: true, blockEnd: true },
    }),
    prisma.bookingAllocation.findMany({
      where: {
        bookingUnitId: { in: ids }, blockStart: { lt: blockEnd }, blockEnd: { gt: blockStart },
        OR: [{ status: "CONFIRMED" }, { status: "HELD", expiresAt: { gt: now } }],
      },
      select: { bookingUnitId: true, blockStart: true, blockEnd: true },
    }),
  ]);

  function groupByUnit<T extends { bookingUnitId: string }>(rows: T[]): Map<string, T[]> {
    const byUnit = new Map<string, T[]>();
    for (const row of rows) {
      const current = byUnit.get(row.bookingUnitId);
      if (current) current.push(row);
      else byUnit.set(row.bookingUnitId, [row]);
    }
    return byUnit;
  }
  const exceptionsByUnit = groupByUnit(exceptions);
  const blocksByUnit = groupByUnit(blocks);
  const allocationsByUnit = groupByUnit(allocations);

  for (const { offerId, unit, window } of eligible) {
    if (result[offerId] === "AVAILABLE") continue;
    const blocked = (blocksByUnit.get(unit.id) ?? []).some(item => overlapsBookingWindow(item, window));
    const reserved = (allocationsByUnit.get(unit.id) ?? []).some(item => overlapsBookingWindow(item, window));
    if (!blocked && !reserved && isWithinSchedule(window, unit.rules, exceptionsByUnit.get(unit.id) ?? [])) {
      result[offerId] = "AVAILABLE";
    }
  }
  return result;
}
