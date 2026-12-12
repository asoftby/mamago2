/**
 * Opening Hours Service
 * Business logic for calculating opening hours status
 */

import { fromZonedTime } from "date-fns-tz";
import { calendarWindows, clockLabel, clockMinutes, shiftCalendarDate } from "@/domain/opening-hours/calendarWindows";
import type { PrismaClient, Place, Offer } from "../../types";
import {
  type OpeningHoursWithRelations,
  type OpeningHoursScheduleLike,
  type OpeningStatus,
  type TimeInterval,
} from "./openingHours.types";
import {
  formatDateInTimezone,
  getTimeStringInTimezone,
} from "./openingHours.utils";

/**
 * Get effective opening hours for a place/offer
 * Handles inheritance for offers
 *
 * @param prisma - Prisma client
 * @param place - Place entity
 * @param offer - Optional offer entity
 * @returns OpeningHours with relations or null
 */
export async function getEffectiveOpeningHours(
  prisma: PrismaClient,
  place: Place,
  offer?: Offer
): Promise<OpeningHoursWithRelations | null> {
  // If offer provided and not inheriting, use offer's hours
  if (offer && !offer.inheritPlaceOpeningHours && offer.openingHoursId) {
    const offerHours = await prisma.openingHours.findUnique({
      where: { id: offer.openingHoursId },
      include: {
        rules: {
          include: {
            intervals: {
              orderBy: { sortOrder: "asc" },
            },
          },
        },
        exceptions: {
          include: {
            intervals: {
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
    });
    return offerHours;
  }

  // Otherwise use place's hours
  if (place.openingHoursId) {
    const placeHours = await prisma.openingHours.findUnique({
      where: { id: place.openingHoursId },
      include: {
        rules: {
          include: {
            intervals: {
              orderBy: { sortOrder: "asc" },
            },
          },
        },
        exceptions: {
          include: {
            intervals: {
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
    });
    return placeHours;
  }

  return null;
}

/**
 * Get today's opening intervals
 * Considers exceptions and weekly rules
 *
 * @param openingHours - Opening hours with relations
 * @param now - Current date/time
 * @returns Array of time intervals for today
 */
export function getTodayIntervals(
  openingHours: OpeningHoursScheduleLike,
  now: Date
): TimeInterval[] {
  return calendarWindows(openingHours, formatDateInTimezone(now, openingHours.timezone))
    .map(w => ({ startTime: clockLabel(w.startMin), endTime: w.startMin === 0 && w.endMin === 1440 ? "24:00" : clockLabel(w.endMin) }));
}

/**
 * Check if currently open
 *
 * @param openingHours - Opening hours with relations
 * @param now - Current date/time
 * @returns True if open now
 */
export function isOpenNow(
  openingHours: OpeningHoursScheduleLike,
  now: Date
): boolean {
  const mode = openingHours.mode;

  // Handle special modes
  if (mode === "ALWAYS_OPEN") {
    return true;
  }

  if (mode === "BY_APPOINTMENT" || mode === "TEMPORARILY_CLOSED") {
    return false;
  }

  return currentWindow(openingHours, now) !== undefined;
}

/**
 * Get next opening time if currently closed
 *
 * @param openingHours - Opening hours with relations
 * @param now - Current date/time
 * @returns Next opening time or null if not applicable
 */
export function getNextOpeningTime(
  openingHours: OpeningHoursScheduleLike,
  now: Date
): Date | null {
  const mode = openingHours.mode;

  // Special modes don't have "next opening"
  if (mode === "ALWAYS_OPEN" || mode === "BY_APPOINTMENT" || mode === "TEMPORARILY_CLOSED") {
    return null;
  }

  // If currently open, no "next opening"
  if (isOpenNow(openingHours, now)) {
    return null;
  }

  const next = findNextOpening(openingHours, now);
  return next ? fromZonedTime(next.date + "T" + next.time + ":00", openingHours.timezone) : null;
}

const WEEKDAY_SHORT_RU = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"] as const;

type NextOpening = { time: string; day: string; date: string };

function currentWindow(openingHours: OpeningHoursScheduleLike, now: Date) {
  const date = formatDateInTimezone(now, openingHours.timezone);
  const minute = clockMinutes(getTimeStringInTimezone(now, openingHours.timezone));
  if (minute === null) return undefined;
  return calendarWindows(openingHours, date).find(w => minute >= w.startMin && minute < w.endMin);
}

function findNextOpening(openingHours: OpeningHoursScheduleLike, now: Date): NextOpening | null {
  const today = formatDateInTimezone(now, openingHours.timezone);
  const minute = clockMinutes(getTimeStringInTimezone(now, openingHours.timezone));
  if (minute === null) return null;
  for (let daysAhead = 0; daysAhead <= 7; daysAhead++) {
    const date = shiftCalendarDate(today, daysAhead);
    const window = calendarWindows(openingHours, date).find(w => daysAhead > 0 || w.startMin > minute);
    if (!window) continue;
    const day = daysAhead === 0 ? "today" : daysAhead === 1 ? "tomorrow" :
      WEEKDAY_SHORT_RU[new Date(date + "T00:00:00Z").getUTCDay()];
    return { time: clockLabel(window.startMin), day, date };
  }
  return null;
}

/** «в 09:00» / «завтра в 09:00» / «в пн в 09:00». */
function describeNextOpening(openingHours: OpeningHoursScheduleLike, now: Date): string | null {
  const next = findNextOpening(openingHours, now);
  if (!next) return null;
  if (next.day === "today") return `в ${next.time}`;
  if (next.day === "tomorrow") return `завтра в ${next.time}`;
  return `в ${next.day} в ${next.time}`;
}

/** Коротко: «с 09:00» (сегодня/завтра) или «пн, с 09:00». */
function describeNextOpeningShort(openingHours: OpeningHoursScheduleLike, now: Date): string | null {
  const next = findNextOpening(openingHours, now);
  if (!next) return null;
  if (next.day === "today" || next.day === "tomorrow") return `с ${next.time}`;
  return `${next.day}, с ${next.time}`;
}

/**
 * Get detailed opening status with message
 *
 * @param openingHours - Opening hours with relations
 * @param now - Current date/time
 * @returns Opening status with human-readable message
 */
export function getOpeningStatus(
  openingHours: OpeningHoursScheduleLike,
  now: Date
): OpeningStatus {
  const mode = openingHours.mode;

  // Handle ALWAYS_OPEN
  if (mode === "ALWAYS_OPEN") {
    return {
      isOpen: true,
      status: "always_open",
      message: "Круглосуточно",
    };
  }

  // Handle BY_APPOINTMENT
  if (mode === "BY_APPOINTMENT") {
    return {
      isOpen: false,
      status: "by_appointment",
      message: "По записи",
    };
  }

  // Handle TEMPORARILY_CLOSED
  if (mode === "TEMPORARILY_CLOSED") {
    const note = openingHours.note || "Временно закрыто";
    return {
      isOpen: false,
      status: "temporarily_closed",
      message: note,
    };
  }

  // WEEKLY mode
  const isOpen = isOpenNow(openingHours, now);
  const timezone = openingHours.timezone;
  const intervals = getTodayIntervals(openingHours, now);

  if (isOpen) {
    const window = currentWindow(openingHours, now);
    if (window && window.startMin === 0 && window.endMin === 1440) {
      return { isOpen: true, status: "open", message: "Открыто круглосуточно", statusShort: "круглосуточно", todayIntervals: intervals };
    }
    const closingTime = window ? clockLabel(window.endMin) : null;

    if (closingTime) {
      return {
        isOpen: true,
        status: "open",
        message: `Открыто до ${closingTime}`,
        statusDetail: `закроется в ${closingTime.slice(0, 5)}`,
        statusShort: `до ${closingTime.slice(0, 5)}`,
        todayIntervals: intervals,
      };
    }

    return {
      isOpen: true,
      status: "open",
      message: "Открыто",
      todayIntervals: intervals,
    };
  }

  // Currently closed
  const nextOpening = getNextOpeningTime(openingHours, now);
  const nextOpeningText = describeNextOpening(openingHours, now);
  const statusDetail = nextOpeningText ? `откроется ${nextOpeningText}` : undefined;
  const statusShort = describeNextOpeningShort(openingHours, now) ?? undefined;

  if (nextOpening) {
    const nextOpeningTime = getTimeStringInTimezone(nextOpening, timezone);
    const nextOpeningDate = formatDateInTimezone(nextOpening, timezone);
    const todayDate = formatDateInTimezone(now, timezone);

    if (nextOpeningDate === todayDate) {
      // Opens later today
      return {
        isOpen: false,
        status: "closed",
        message: `Сейчас закрыто • Откроется в ${nextOpeningTime}`,
        statusDetail,
        statusShort,
        nextChange: nextOpening,
        todayIntervals: intervals,
      };
    }

    // Opens on a future day
    return {
      isOpen: false,
      status: "closed",
      message: "Сейчас закрыто",
      statusDetail,
      statusShort,
      nextChange: nextOpening,
      todayIntervals: intervals,
    };
  }

  // No next opening found
  return {
    isOpen: false,
    status: "closed",
    message: "Сейчас закрыто",
    statusDetail,
    statusShort,
    todayIntervals: intervals,
  };
}
