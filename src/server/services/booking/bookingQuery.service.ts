/**
 * Booking Query Service
 * Чтение и обновление заявок для бизнес-кабинета.
 */

import { BOOKING_DECISION_STATUSES } from "@/lib/booking/guestBookingSms";
import { lockBookingUnits } from "./resourceAllocation";
import prisma from "@/lib/prisma";
import { resolveBookingServiceEnd } from "@/lib/booking/effectiveServiceEnd";
import { allocationTransition } from "./allocationTransition";
import { getBusinessBookingDecisionAvailability } from "./bookingDecisionAvailability.service";
import { assertActiveBookingHold, BookingHoldExpiredError } from "./bookingHold";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { BookingKind, BookingStatus, Prisma, PublicationType } from "@prisma/client";
import { buildBookingDisplay } from "./booking.formatters";
import type { BookingDisplay } from "./booking.types";
import { recordStatusChanged } from "./bookingActivity.service";
import {
  childrenOutsideEventAge,
  eventAgeRuleFromActivity,
  parseStoredChildren,
  type StoredBookingChild,
} from "@/lib/booking/bookingParticipants";
import {
  notifyUserBookingConfirmed,
  notifyUserBookingCancelled,
  notifyUserBookingCompleted,
  notifyUserBookingFeedbackRequest,
} from "@/server/services/notification.service";
import { lockPlanItemForBooking, releaseDeclinedBookingPlanItem } from "@/server/family/planBooking.service";
import {
  trackBookingConfirmed,
  trackBookingCompleted,
  trackBookingCancelled,
} from "@/server/analytics/trackBookingEvent";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BusinessBookingItem {
  id: string;
  requestNumber: number;
  source?: "MANUAL" | null;
  status: BookingStatus;
  publicationType: string;
  createdAt: string;
  /** Effective service end (explicit, session or Minsk date), for contact access. */
  endsAt: string | null;

  // Normalized display (computed, not stored)
  display: BookingDisplay;

  // Publication refs
  offerId: string | null;
  activityId: string | null;
  placeId: string | null;
  offer: {
    id: string;
    title: string;
    slug: string | null;
    priceFrom: number | null;
    priceText: string | null;
  } | null;
  activity: {
    id: string;
    title: string;
    slug: string | null;
    priceFrom: number | null;
    priceText: string | null;
    currency: string | null;
  } | null;
  place: { id: string; title: string; slug: string | null } | null;

  // Class group and tariff snapshot
  classGroupId: string | null;
  classGroupTitle: string | null;
  classTariffId: string | null;
  classTariffTitle: string | null;
  classTariffPrice: string | null;
  classTariffUnit: string | null;
  bookingPriceSnapshot: Prisma.JsonValue | null;
  bookingTotalByn: string | null;
  campShiftId: string | null;
  campShiftTitle: string | null;
  campShiftDateFrom: string | null;
  campShiftDateTo: string | null;

  // Customer
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  customerComment: string | null;

  // Child
  childName: string | null;
  childAge: number | null;

  // Counts
  adultsCount: number;
  childrenCount: number;
  /** Дети из заявки (только имя и возраст). */
  participantChildren: StoredBookingChild[];
  /** Дети, чей возраст вне диапазона события (мягкая пометка, решение за бизнесом). */
  participantsOutsideAge: StoredBookingChild[];
  /** Подпись диапазона события, если он задан («6–11 лет»). */
  eventAgeLabel: string | null;

  // Date/time (for non-camp bookings)
  requestedDate: string | null;
  requestedTime: string | null;
  session: { id: string; startsAt: string } | null;

  // Stale lead signals (computed)
  isStale: boolean;
  staleType: "BOOKING_STALE" | "BOOKING_NEEDS_ATTENTION" | null;

  // Direct link. A guest request (no account) can never have a chat.
  hasCustomerAccount: boolean;
  /** Existing Direct thread for this request (id only, never message text). */
  directThreadId: string | null;
  /** Platform policy allows Direct for this publication type; null = not evaluated by the caller. */
  directAvailable: boolean | null;
  /** Reason from the last business rejection, only populated for single-order detail. */
  rejectionReason?: string | null;
  cancellationActor?: "BUSINESS" | null;
}

export interface GetBusinessBookingsOptions {
  businessId: string;
  status?: BookingStatus;
  date?: Date;
  weekStart?: Date;
}

export interface WeekDayCount {
  date: string;
  total: number;
  newCount: number;
  confirmedCount: number;
}

export interface BookingStatusCounts {
  all: number;
  new: number;
  confirmed: number;
  completed: number;
  rejected: number;
}

export interface GetBusinessBookingsResult {
  items: BusinessBookingItem[];
  counts: BookingStatusCounts;
  weekCounts?: WeekDayCount[];
}

// ─── Prisma select shape ──────────────────────────────────────────────────────

const BOOKING_SELECT = {
  id: true,
  requestNumber: true,
  userId: true,
  status: true,
  source: true,
  publicationType: true,
  createdAt: true,
  endsAt: true,
  startsAt: true,
  offerSessionId: true,
  offerSession: { select: { startAt: true, endAt: true } },
  lastActivityAt: true,
  firstResponseAt: true,
  completedAt: true,
  rejectedAt: true,
  responseTimeMinutes: true,

  offerId: true,
  activityId: true,
  placeId: true,
  offer: { select: { id: true, title: true, slug: true, priceFrom: true, priceText: true } },
  activity: {
    select: {
      id: true, title: true, slug: true, priceFrom: true, priceText: true, currency: true,
      agePolicy: true, ageTags: true, ageMinMonths: true, ageMaxMonths: true,
    },
  },
  place: { select: { id: true, title: true, slug: true } },

  classGroupId: true,
  classGroupTitle: true,
  classTariffId: true,
  classTariffTitle: true,
  classTariffPrice: true,
  classTariffUnit: true,
  bookingPriceSnapshot: true,
  bookingTotalByn: true,
  campShiftId: true,
  campShiftTitle: true,
  campShiftDateFrom: true,
  campShiftDateTo: true,

  customerName: true,
  customerPhone: true,
  customerEmail: true,
  customerComment: true,

  childName: true,
  childAge: true,
  participantChildren: true,

  adultsCount: true,
  childrenCount: true,

  requestedDate: true,
  requestedTime: true,
  session: { select: { id: true, startsAt: true } },
} as const;

// ─── Stale helpers (mirrors bookingStale.service thresholds) ─────────────────

const STALE_NEW_MS       = 24 * 3_600_000;
const STALE_CONFIRMED_MS = 72 * 3_600_000;

function computeStale(
  status: BookingStatus,
  createdAt: Date,
  lastActivityAt: Date,
): { isStale: boolean; staleType: "BOOKING_STALE" | "BOOKING_NEEDS_ATTENTION" | null } {
  const now = Date.now();
  if (status === BookingStatus.NEW && now - createdAt.getTime() > STALE_NEW_MS) {
    return { isStale: true, staleType: "BOOKING_STALE" };
  }
  if (status === BookingStatus.CONFIRMED && now - lastActivityAt.getTime() > STALE_CONFIRMED_MS) {
    return { isStale: true, staleType: "BOOKING_NEEDS_ATTENTION" };
  }
  return { isStale: false, staleType: null };
}

// ─── Mapper ───────────────────────────────────────────────────────────────────

function mapBooking(raw: {
  source: "MANUAL" | null;
  id: string;
  requestNumber: number;
  userId: string | null;
  status: BookingStatus;
  publicationType: string;
  createdAt: Date;
  endsAt: Date | null;
  startsAt: Date | null;
  offerSessionId?: string | null;
  offerSession: { startAt: Date | null; endAt: Date | null } | null;
  lastActivityAt: Date;
  offerId: string | null;
  activityId: string | null;
  placeId: string | null;
  offer: {
    id: string;
    title: string;
    slug: string | null;
    priceFrom: number | null;
    priceText: string | null;
  } | null;
  activity: {
    id: string;
    title: string;
    slug: string | null;
    priceFrom: number | null;
    priceText: string | null;
    currency: string | null;
    agePolicy?: string | null;
    ageTags?: string[] | null;
    ageMinMonths?: number | null;
    ageMaxMonths?: number | null;
  } | null;
  place: { id: string; title: string; slug: string | null } | null;
  classGroupId: string | null;
  classGroupTitle: string | null;
  classTariffId: string | null;
  classTariffTitle: string | null;
  classTariffPrice: string | null;
  classTariffUnit: string | null;
  bookingPriceSnapshot: Prisma.JsonValue | null;
  bookingTotalByn: Prisma.Decimal | null;
  campShiftId: string | null;
  campShiftTitle: string | null;
  campShiftDateFrom: Date | null;
  campShiftDateTo: Date | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  customerComment: string | null;
  childName: string | null;
  childAge: number | null;
  participantChildren?: unknown;
  adultsCount: number;
  childrenCount: number;
  requestedDate: Date | null;
  requestedTime: string | null;
  session: { id: string; startsAt: Date } | null;
}): BusinessBookingItem {
  const campShiftDateFrom = raw.campShiftDateFrom?.toISOString() ?? null;
  const campShiftDateTo = raw.campShiftDateTo?.toISOString() ?? null;
  const requestedDate = raw.requestedDate?.toISOString() ?? null;
  // Event bookings point at ActivitySession; class and service bookings keep the
  // chosen slot on the request itself, and the cabinet must show it too.
  const session = raw.session
    ? { id: raw.session.id, startsAt: raw.session.startsAt.toISOString() }
    : raw.startsAt
      ? { id: raw.offerSessionId ?? raw.id, startsAt: raw.startsAt.toISOString() }
      : null;

  const display = buildBookingDisplay({
    classGroupId: raw.classGroupId,
    classGroupTitle: raw.classGroupTitle,
    classTariffId: raw.classTariffId,
    classTariffTitle: raw.classTariffTitle,
    classTariffPrice: raw.classTariffPrice,
    classTariffUnit: raw.classTariffUnit,
    campShiftId: raw.campShiftId,
    campShiftTitle: raw.campShiftTitle,
    campShiftDateFrom,
    campShiftDateTo,
    offerId: raw.offerId,
    activityId: raw.activityId,
    placeId: raw.placeId,
    offer: raw.offer,
    activity: raw.activity,
    place: raw.place,
    childName: raw.childName,
    childAge: raw.childAge,
    customerName: raw.customerName ?? "",
    requestedDate,
    requestedTime: raw.requestedTime,
    session,
  });

  const { isStale, staleType } = computeStale(raw.status, raw.createdAt, raw.lastActivityAt);
  const participantChildren = parseStoredChildren(raw.participantChildren);
  const ageRule = eventAgeRuleFromActivity(raw.activity);

  return {
    id: raw.id,
    requestNumber: raw.requestNumber,
    status: raw.status,
    source: raw.source,
    publicationType: raw.publicationType,
    createdAt: raw.createdAt.toISOString(),
    endsAt: resolveBookingServiceEnd(raw)?.toISOString() ?? null,
    display,

    offerId: raw.offerId,
    activityId: raw.activityId,
    placeId: raw.placeId,
    offer: raw.offer,
    activity: raw.activity
      ? {
          id: raw.activity.id,
          title: raw.activity.title,
          slug: raw.activity.slug,
          priceFrom: raw.activity.priceFrom,
          priceText: raw.activity.priceText,
          currency: raw.activity.currency,
        }
      : null,
    place: raw.place,

    classGroupId: raw.classGroupId,
    classGroupTitle: raw.classGroupTitle,
    classTariffId: raw.classTariffId,
    classTariffTitle: raw.classTariffTitle,
    classTariffPrice: raw.classTariffPrice,
    classTariffUnit: raw.classTariffUnit,
    bookingPriceSnapshot: raw.bookingPriceSnapshot,
    bookingTotalByn: raw.bookingTotalByn?.toString() ?? null,
    campShiftId: raw.campShiftId,
    campShiftTitle: raw.campShiftTitle,
    campShiftDateFrom,
    campShiftDateTo,

    customerName: raw.customerName ?? "",
    customerPhone: raw.customerPhone ?? "",
    customerEmail: raw.customerEmail,
    customerComment: raw.customerComment,

    childName: raw.childName,
    childAge: raw.childAge,

    adultsCount: raw.adultsCount,
    childrenCount: raw.childrenCount,
    participantChildren,
    participantsOutsideAge: childrenOutsideEventAge(participantChildren, ageRule),
    eventAgeLabel: ageRule ? ageRule.label : null,

    requestedDate,
    requestedTime: raw.requestedTime,
    session,

    isStale,
    staleType,

    hasCustomerAccount: raw.userId !== null,
    directThreadId: null,
    directAvailable: null,
    rejectionReason: null,
  };
}

/** One query for the whole page of bookings (tenant-scoped); fills directThreadId in place. */
async function attachDirectThreadIds(items: BusinessBookingItem[], businessId: string): Promise<void> {
  const withAccount = items.filter((i) => i.hasCustomerAccount);
  if (withAccount.length === 0) return;
  const threads = await prisma.directThread.findMany({
    where: { businessId, bookingRequestId: { in: withAccount.map((i) => i.id) } },
    select: { id: true, bookingRequestId: true },
  });
  const byBooking = new Map(threads.map((t) => [t.bookingRequestId, t.id]));
  for (const item of withAccount) item.directThreadId = byBooking.get(item.id) ?? null;
}

// ─── Query ────────────────────────────────────────────────────────────────────

export async function getBusinessBookings(
  opts: GetBusinessBookingsOptions,
): Promise<GetBusinessBookingsResult> {
  const { businessId, status, date, weekStart } = opts;

  // ── Date filter ──
  let dateFilter: Record<string, unknown> | undefined;
  if (date) {
    const nextDay = new Date(date);
    nextDay.setDate(nextDay.getDate() + 1);
    dateFilter = {
      OR: [
        { requestedDate: { gte: date, lt: nextDay } },
        { campShiftDateFrom: { gte: date, lt: nextDay } },
        { session: { startsAt: { gte: date, lt: nextDay } } },
        { startsAt: { gte: date, lt: nextDay } },
      ],
    };
  }

  const baseWhere = {
    businessId,
    kind: BookingKind.STANDARD,
    ...(dateFilter ?? {}),
  };

  // ── Fetch items + counts in parallel ──
  const [rows, countRows] = await Promise.all([
    prisma.bookingRequest.findMany({
      where: { ...baseWhere, ...(status ? { status } : {}) },
      select: BOOKING_SELECT,
      // NEW first, then newest first within each status group
      orderBy: [
        {
          status: "asc", // NEW sorts before CONFIRMED/COMPLETED/REJECTED alphabetically
        },
        { createdAt: "desc" },
      ],
      take: 200,
    }),
    // Count per status (always unfiltered by status for accurate tab counts)
    prisma.bookingRequest.groupBy({
      by: ["status"],
      where: baseWhere,
      _count: { _all: true },
    }),
  ]);

  // Sort: NEW first, then by createdAt desc
  const sorted = [...rows].sort((a, b) => {
    if (a.status === BookingStatus.NEW && b.status !== BookingStatus.NEW) return -1;
    if (a.status !== BookingStatus.NEW && b.status === BookingStatus.NEW) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const items = sorted.map(mapBooking);
  await attachDirectThreadIds(items, businessId);

  // ── Build counts ──
  const countMap = new Map(countRows.map((r) => [r.status, r._count._all]));
  const counts: BookingStatusCounts = {
    all: countRows.reduce((sum, r) => sum + r._count._all, 0),
    new: countMap.get(BookingStatus.NEW) ?? 0,
    confirmed: countMap.get(BookingStatus.CONFIRMED) ?? 0,
    completed: countMap.get(BookingStatus.COMPLETED) ?? 0,
    rejected: countMap.get(BookingStatus.REJECTED) ?? 0,
  };

  // ── Week counts ──
  let weekCounts: WeekDayCount[] | undefined;
  if (weekStart) {
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);

    const weekRows = await prisma.bookingRequest.findMany({
      where: {
        businessId,
        kind: BookingKind.STANDARD,
        createdAt: { gte: weekStart, lt: weekEnd },
      },
      select: { createdAt: true, status: true },
    });

    weekCounts = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(weekStart);
      day.setDate(day.getDate() + i);
      const dayStr = day.toISOString().split("T")[0]!;
      const nextDay = new Date(day);
      nextDay.setDate(nextDay.getDate() + 1);

      const dayRows = weekRows.filter((r) => {
        const d = r.createdAt;
        return d >= day && d < nextDay;
      });

      weekCounts.push({
        date: dayStr,
        total: dayRows.length,
        newCount: dayRows.filter((r) => r.status === BookingStatus.NEW).length,
        confirmedCount: dayRows.filter((r) => r.status === BookingStatus.CONFIRMED).length,
      });
    }
  }

  return { items, counts, weekCounts };
}

/** Direct tenant-scoped STANDARD detail lookup; independent of the capped calendar list. */
export async function getBusinessBookingById(
  bookingId: string,
  businessId: string,
): Promise<BusinessBookingItem | null> {
  const row = await prisma.bookingRequest.findFirst({
    where: { id: bookingId, businessId, kind: BookingKind.STANDARD },
    select: BOOKING_SELECT,
  });
  if (!row) return null;
  const item = mapBooking(row);
  if (item.status === BookingStatus.REJECTED || item.status === BookingStatus.CANCELLED) {
    const activity = await prisma.bookingActivity.findFirst({
      where: { bookingId, type: "STATUS_CHANGED" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { payload: true, actorType: true },
    });
    const payload = activity?.payload;
    item.cancellationActor = activity?.actorType === "BUSINESS" &&
      payload && typeof payload === "object" && !Array.isArray(payload) && payload.to === item.status
      ? "BUSINESS" : null;
    item.rejectionReason = payload && typeof payload === "object" && !Array.isArray(payload) &&
      typeof payload.reason === "string" ? payload.reason : null;
  }
  await attachDirectThreadIds([item], businessId);
  return item;
}

// ─── Status update ────────────────────────────────────────────────────────────

/** Допустимые переходы статусов */
const ALLOWED_TRANSITIONS: Partial<Record<BookingStatus, BookingStatus[]>> = {
  [BookingStatus.NEW]: [BookingStatus.CONFIRMED, BookingStatus.REJECTED],
  [BookingStatus.CONFIRMED]: [BookingStatus.COMPLETED, BookingStatus.CANCELLED],
};

export class BookingStatusTransitionError extends Error {
  constructor(from: BookingStatus, to: BookingStatus) {
    super(`Нельзя перевести заявку из статуса ${from} в ${to}`);
    this.name = "BookingStatusTransitionError";
  }
}

export class BookingDecisionCapacityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingDecisionCapacityError";
  }
}

export class BookingOwnershipError extends Error {
  constructor() {
    super("Заявка не принадлежит этому бизнесу");
    this.name = "BookingOwnershipError";
  }
}

export async function updateBookingStatus(
  bookingId: string,
  businessId: string,
  newStatus: BookingStatus,
  actor?: {
    actorId?: string | null;
    actorRole: string;
    reason?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<BusinessBookingItem> {
  // 1. Загружаем заявку
  const existing = await prisma.bookingRequest.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      businessId: true,
      kind: true,
      publicationType: true,
      activityId: true,
      planItemId: true,
      classGroupId: true, offerSessionId: true, startsAt: true,
      allocations: { select: { bookingUnitId: true } },
      status: true,
      createdAt: true,
      firstResponseAt: true,
      userId: true,
      offer: { select: { id: true, title: true } },
      activity: { select: { id: true, title: true } },
      place: { select: { id: true, title: true } },
    },
  });

  if (!existing) {
    throw new Error("Заявка не найдена");
  }

  // 2. Проверяем владельца
  if (existing.businessId !== businessId) {
    throw new BookingOwnershipError();
  }

  // Existing STANDARD status buttons cannot change PARTY proposals or calendar holds.
  if (existing.kind !== BookingKind.STANDARD) {
    throw new BookingStatusTransitionError(existing.status, newStatus);
  }

  // 3. Проверяем допустимость перехода
  const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(newStatus)) {
    throw new BookingStatusTransitionError(existing.status, newStatus);
  }

  // 4. Вычисляем derived fields для этого перехода
  const now = new Date();
  const recordDecisionHistory = BOOKING_DECISION_STATUSES.has(newStatus);
  const derivedData: {
    firstResponseAt?: Date;
    responseTimeMinutes?: number;
    completedAt?: Date;
    rejectedAt?: Date;
  } = {};

  if (newStatus === BookingStatus.CONFIRMED && existing.status === BookingStatus.NEW) {
    // Первый ответ: NEW → CONFIRMED
    if (!existing.firstResponseAt) {
      derivedData.firstResponseAt = now;
      derivedData.responseTimeMinutes = Math.round(
        (now.getTime() - existing.createdAt.getTime()) / 60_000,
      );
    }
  } else if (newStatus === BookingStatus.COMPLETED) {
    // Завершение: CONFIRMED → COMPLETED
    derivedData.completedAt = now;
  } else if (newStatus === BookingStatus.REJECTED) {
    // Отклонение: NEW|CONFIRMED → REJECTED
    derivedData.rejectedAt = now;
  }

  // 5. Обновляем
  // Keep the request status and its resource allocation in one transaction.
  // A confirmed booking must never lose its resource when the original hold expires.
  const updated = await prisma.$transaction(async (tx) => {
    // Use the same Activity -> PlanItem -> BookingRequest order as creation
    // for every event transition. FK checks during plan cleanup can acquire
    // an Activity lock even when the status change does not change capacity.
    if (existing.publicationType === PublicationType.EVENT && existing.activityId) {
      await tx.$queryRaw`SELECT "id" FROM "Activity"
        WHERE "id" = ${existing.activityId} AND "businessId" = ${businessId} FOR UPDATE`;
    }
    if (newStatus === BookingStatus.CONFIRMED) {
      if (existing.classGroupId) {
        await tx.$queryRaw`SELECT "id" FROM "OfferClassGroup" WHERE "id" = ${existing.classGroupId} FOR UPDATE`;
      }
      if (!await lockBookingUnits(tx, businessId, existing.allocations.map((a) => a.bookingUnitId))) {
        throw new BookingDecisionCapacityError("Ресурс больше недоступен");
      }
      if (existing.offerSessionId) {
        await tx.$queryRaw`SELECT "id" FROM "OfferSession" WHERE "id" = ${existing.offerSessionId} FOR UPDATE`;
      } else if (existing.offer && existing.startsAt && existing.allocations.length === 0) {
        // Legacy requests may have the exact window but no persisted session ID.
        await tx.$queryRaw`SELECT "id" FROM "OfferSession"
          WHERE "offerId" = ${existing.offer.id}
            AND "startAt" = (${existing.startsAt}::timestamptz AT TIME ZONE 'UTC') FOR UPDATE`;
      }
    }
    // Lock the shared plan item before any request row. Deletion sets the FK
    // of sibling requests to null; taking request locks first can deadlock.
    if (existing.planItemId) await lockPlanItemForBooking(tx, existing.planItemId);
    // Serialize concurrent status updates for the same request before reading state.
    await tx.$queryRaw`SELECT "id" FROM "BookingRequest" WHERE "id" = ${bookingId} FOR UPDATE`;
    const current = await tx.bookingRequest.findUnique({
      where: { id: bookingId },
      select: { status: true, businessId: true, kind: true, holdUntil: true, userId: true },
    });
    if (!current || current.businessId !== businessId) throw new BookingOwnershipError();
    if (current.kind !== BookingKind.STANDARD ||
        !ALLOWED_TRANSITIONS[current.status]?.includes(newStatus)) {
      throw new BookingStatusTransitionError(current.status, newStatus);
    }

    // Evaluate after acquiring the request row lock: a wait on a competing
    // status update must not allow confirmation using a stale pre-lock clock.
    const checkedAt = new Date();
    assertActiveBookingHold(newStatus, current.holdUntil, checkedAt);
    if (newStatus === BookingStatus.CONFIRMED) {
      const decision = await getBusinessBookingDecisionAvailability(tx, bookingId, businessId, checkedAt);
      if (!decision?.canConfirm) {
        throw new BookingDecisionCapacityError(
          decision?.message ?? "Недостаточно мест. Обновите заявку перед подтверждением",
        );
      }
    }

    const allocations = await tx.bookingAllocation.findMany({
      where: { bookingRequestId: bookingId },
      select: { id: true, status: true, expiresAt: true },
    });
    const allocationTarget = allocationTransition(newStatus, allocations, checkedAt);
    if (allocationTarget === "CONFIRMED") {
      await tx.bookingAllocation.updateMany({
        where: { bookingRequestId: bookingId, status: "HELD" },
        data: { status: "CONFIRMED", expiresAt: null },
      });
    } else if (allocationTarget === "RELEASED") {
      await tx.bookingAllocation.updateMany({
        where: { bookingRequestId: bookingId, status: { in: ["HELD", "CONFIRMED"] } },
        data: { status: "RELEASED", expiresAt: null },
      });
    }

    const result = await tx.bookingRequest.updateMany({
      where: {
        id: bookingId, status: current.status,
        ...(newStatus === BookingStatus.CONFIRMED && current.holdUntil
          ? { holdUntil: { gt: checkedAt } } : {}),
      },
      data: { status: newStatus, ...derivedData,
        ...(recordDecisionHistory ? { lastActivityAt: checkedAt } : {}),
      },
    });
    if (result.count !== 1) {
      // Only NEW -> CONFIRMED can be guarded by holdUntil here.
      if (newStatus === BookingStatus.CONFIRMED && current.holdUntil) {
        throw new BookingHoldExpiredError();
      }
      throw new BookingStatusTransitionError(current.status, newStatus);
    }
    if (newStatus === BookingStatus.REJECTED || newStatus === BookingStatus.CANCELLED) {
      await releaseDeclinedBookingPlanItem(tx, bookingId);
    }
    if (recordDecisionHistory) {
      // Persist before commit. Fire-and-forget status history can race with
      // the immediate details GET, so a required reason cannot use that path.
      const activity = await tx.bookingActivity.create({
        select: { id: true },
        data: {
          bookingId, type: "STATUS_CHANGED", actorType: actor?.actorId ? "BUSINESS" : "SYSTEM",
          actorId: actor?.actorId ?? null,
          payload: { from: current.status, to: newStatus, reason: actor?.reason?.trim() ?? null },
        },
      });
      if (!current.userId && actor?.actorId) {
        await tx.bookingSmsDelivery.create({
          data: { bookingId, decisionActivityId: activity.id, decisionStatus: newStatus },
        });
      }
    }
    return tx.bookingRequest.findUniqueOrThrow({
      where: { id: bookingId },
      select: BOOKING_SELECT,
    });
  });

  await logAdminAudit({
    actorId: actor?.actorId ?? null,
    actorRole: actor?.actorRole ?? "BUSINESS",
    action: "BOOKING_STATUS_CHANGED",
    entityType: "BOOKING_REQUEST",
    entityId: bookingId,
    before: {
      status: existing.status,
      firstResponseAt: existing.firstResponseAt?.toISOString() ?? null,
    },
    after: {
      status: updated.status,
      firstResponseAt: updated.firstResponseAt?.toISOString() ?? null,
      completedAt: updated.completedAt?.toISOString() ?? null,
      rejectedAt: updated.rejectedAt?.toISOString() ?? null,
      responseTimeMinutes: updated.responseTimeMinutes ?? null,
    },
    reason: actor?.reason ?? null,
    metadata: {
      businessId,
      previousStatus: existing.status,
      nextStatus: updated.status,
      ...((actor?.metadata as Record<string, unknown> | null) ?? {}),
    },
  });

  // Fire-and-forget: activity event
  if (!recordDecisionHistory) {
    recordStatusChanged(bookingId, existing.status, newStatus, actor?.actorId);
  }

  // Fire-and-forget: analytics tracking
  if (newStatus === BookingStatus.CONFIRMED) {
    void trackBookingConfirmed({
      userId: updated.userId ?? null,
      bookingId,
      entityType: "OFFER",
      entityId: existing.offer?.id ?? "",
      vertical: "CITY",
      metadata: {
        status: newStatus,
        responseTimeMinutes: derivedData.responseTimeMinutes,
        source: "admin",
        surface: "web",
      },
    });
  } else if (newStatus === BookingStatus.COMPLETED) {
    void trackBookingCompleted({
      userId: updated.userId ?? null,
      bookingId,
      entityType: "OFFER",
      entityId: existing.offer?.id ?? "",
      vertical: "CITY",
      metadata: {
        status: newStatus,
        source: "admin",
        surface: "web",
      },
    });
  } else if (newStatus === BookingStatus.REJECTED || newStatus === BookingStatus.CANCELLED) {
    void trackBookingCancelled({
      userId: updated.userId ?? null,
      bookingId,
      entityType: "OFFER",
      entityId: existing.offer?.id ?? "",
      vertical: "CITY",
      metadata: {
        status: newStatus,
        source: "admin",
        surface: "web",
      },
    });
  }

  // Fire-and-forget: user lifecycle notifications (только если заявка от авторизованного пользователя)
  if (updated.userId) {
    const publicationTitle =
      existing.offer?.title ?? existing.activity?.title ?? existing.place?.title ?? null;

    const notifyParams = {
      userId: updated.userId,
      bookingId,
      publicationTitle,
    };

    if (newStatus === BookingStatus.CONFIRMED) {
      notifyUserBookingConfirmed(notifyParams).catch((err) =>
        console.error("[updateBookingStatus] notifyUserBookingConfirmed failed:", err),
      );
    } else if (newStatus === BookingStatus.REJECTED || newStatus === BookingStatus.CANCELLED) {
      notifyUserBookingCancelled({ ...notifyParams, rejectionReason: actor?.reason ?? null }).catch((err) =>
        console.error("[updateBookingStatus] notifyUserBookingCancelled failed:", err),
      );
    } else if (newStatus === BookingStatus.COMPLETED) {
      notifyUserBookingCompleted(notifyParams).catch((err) =>
        console.error("[updateBookingStatus] notifyUserBookingCompleted failed:", err),
      );
      // Запрос отзыва — отправляем сразу после завершения
      // TODO: когда появится /me/bookings/:id, обновить ctaAction в notifyUserBookingFeedbackRequest
      notifyUserBookingFeedbackRequest(notifyParams).catch((err) =>
        console.error("[updateBookingStatus] notifyUserBookingFeedbackRequest failed:", err),
      );
    }
  }

  const mapped = mapBooking(updated);
  await attachDirectThreadIds([mapped], businessId);
  return mapped;
}
