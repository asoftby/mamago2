import { loadMatchingEventCardSessions } from "@/server/discovery/eventCardBookingAvailability";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { getActivityNotExpiredForPublicWhere, getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";
import {
  resolveSimpleBookingWithAgeRule,
  type ActivityForEventPageInput,
} from "@/lib/event/buildEventPageDataFromPrisma";
import { formatPublicCardPrice } from "@/domain/pricing/publicCardPrice";

/**
 * Booking form data for the «Записаться» button on an event card. Fetched only
 * when the button is tapped (never per card in a list). Uses the same resolver
 * as the event page, so the card and the page offer exactly the same dates.
 * One activity query with upcoming sessions; no-store because seats and
 * sessions change.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const now = new Date();
  const [activity, user] = await Promise.all([
    prisma.activity.findFirst({
      where: { id, type: "EVENT", AND: [
        getPublicActivityDetailWhere(),
        { OR: [getActivityNotExpiredForPublicWhere(localWallClockToUtc(getLocalDateKey(now), "00:00")), { sessions: { none: {} } }] },
      ] },
      select: {
        id: true,
        title: true,
        coverImageUrl: true,
        businessId: true,
        bookingEnabled: true,
        bookingMode: true,
        scheduleMode: true,
        scheduleJson: true,
        agePolicy: true,
        ageTags: true,
        ageMinMonths: true,
        ageMaxMonths: true,
        priceMode: true,
        priceFrom: true,
        priceTo: true,
        place: { select: { title: true } },
        sessions: {
          where: { startsAt: { gt: now }, withdrawnAt: null, OR: [{ isSaleOpen: true }, { isSaleOpen: null }] },
          orderBy: { startsAt: "asc" },
          select: { id: true, startsAt: true, isSaleOpen: true, withdrawnAt: true },
          take: 200,
        },
      },
    }),
    getCurrentUser().catch(() => null),
  ]);
  if (!activity) return NextResponse.json({ error: "Событие недоступно" }, { status: 404 });

  const sessions = activity.bookingMode === "USE_PUBLICATION_SLOTS"
    ? await loadMatchingEventCardSessions(activity, now)
    : activity.sessions;
  const booking = resolveSimpleBookingWithAgeRule(activity.id, { ...activity, sessions } as unknown as ActivityForEventPageInput);
  return NextResponse.json(
    {
      booking: booking ?? null,
      title: activity.title,
      imageUrl: activity.coverImageUrl,
      venue: activity.place?.title ?? null,
      priceLabel: formatPublicCardPrice({
        priceMode: activity.priceMode, priceFrom: activity.priceFrom, priceTo: activity.priceTo,
      }),
      isAuthenticated: Boolean(user),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
