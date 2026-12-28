import { ActivityType, BookingMode, ContentStatus, type Prisma } from "@prisma/client";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { getEventBookingSchedule } from "@/lib/event/eventBookingSchedule";

export const EVENT_BOOKING_QUOTA_EXCEEDED = "EVENT_BOOKING_QUOTA_EXCEEDED";
export const EVENT_BOOKING_QUOTA_MESSAGE =
  "На бесплатном тарифе онлайн-запись доступна для одного активного события. Выберите другой способ записи или подключите бизнес-тариф.";

export class EventBookingQuotaError extends Error {
  readonly code = EVENT_BOOKING_QUOTA_EXCEEDED;
  constructor() {
    super(EVENT_BOOKING_QUOTA_MESSAGE);
    this.name = "EventBookingQuotaError";
  }
}

/** Rollout stays off until a real paid-plan activation path is available. */
export function isEventBookingQuotaEnabled(): boolean {
  return process.env.ENABLE_EVENT_BOOKING_QUOTA === "true";
}

const ACTIVE_STATUSES: ContentStatus[] = [
  ContentStatus.PENDING,
  ContentStatus.PENDING_UPDATE,
  ContentStatus.PUBLISHED,
  ContentStatus.SCHEDULED,
];

// Existing paid plan codes, not a price-dependent or lead-access entitlement.
const PAID_PLAN_CODES = [
  "business_basic",
  "business_pro",
  "business_pro_yearly",
  "business_pro_quarter",
  "business_premium",
];

function activeCalendarEventWhere(now: Date): Prisma.ActivityWhereInput {
  return {
    type: ActivityType.EVENT,
    status: { in: ACTIVE_STATUSES },
    bookingEnabled: true,
    OR: [
      {
        bookingMode: BookingMode.USE_PUBLICATION_SLOTS,
        sessions: { some: { withdrawnAt: null, startsAt: { gt: now } } },
      },
      {
        bookingMode: BookingMode.USE_PUBLICATION_DATES,
        // A date-only booking is still open today after local midnight.
        sessions: { some: { withdrawnAt: null, startsAt: { gte: localWallClockToUtc(getLocalDateKey(now), "00:00") } } },
      },
    ],
  };
}

type QuotaReadDb = Pick<Prisma.TransactionClient, "activity" | "subscription">;

// Date-only calendar entries need not have materialized ActivitySession rows.
function dateOnlyFallbackWhere(now: Date): Prisma.ActivityWhereInput {
  return {
    type: ActivityType.EVENT,
    status: { in: ACTIVE_STATUSES },
    bookingEnabled: true,
    bookingMode: BookingMode.USE_PUBLICATION_DATES,
    NOT: { sessions: { some: { withdrawnAt: null, startsAt: { gte: localWallClockToUtc(getLocalDateKey(now), "00:00") } } } },
  };
}

function hasUpcomingCalendarDate(scheduleJson: unknown, now: Date): boolean {
  const today = getLocalDateKey(now);
  return [...getEventBookingSchedule(scheduleJson, BookingMode.USE_PUBLICATION_DATES).values()]
    .some((slot) => slot.startTime === "" && slot.date >= today);
}

async function activeEventBusinessId(db: QuotaReadDb, activityId: string, now: Date) {
  const activity = await db.activity.findFirst({
    where: { id: activityId, ...activeCalendarEventWhere(now) },
    select: { businessId: true },
  });
  if (activity) return activity.businessId;
  const dateOnly = await db.activity.findFirst({
    where: { id: activityId, ...dateOnlyFallbackWhere(now) },
    select: { businessId: true, scheduleJson: true },
  });
  return dateOnly && hasUpcomingCalendarDate(dateOnly.scheduleJson, now) ? dateOnly.businessId : null;
}

async function hasPaidBookingAccess(db: QuotaReadDb, businessId: string, now: Date) {
  const subscription = await db.subscription.findFirst({
    where: {
      billingAccount: { businessId, status: "ACTIVE" },
      status: { in: ["ACTIVE", "TRIALING"] },
      currentPeriodStart: { lte: now },
      currentPeriodEnd: { gt: now },
      plan: { code: { in: PAID_PLAN_CODES }, price: { gt: 0 } },
    },
    select: { id: true },
  });
  return Boolean(subscription);
}

async function findOtherActiveCalendarEvent(
  db: QuotaReadDb, businessId: string, activityId: string | undefined, now: Date,
) {
  const scope = { businessId, ...(activityId ? { id: { not: activityId } } : {}) };
  const existing = await db.activity.findFirst({
    where: { ...activeCalendarEventWhere(now), ...scope },
    select: { id: true },
  });
  if (existing) return existing;

  // Only inspect date-only calendars without a future materialized session.
  // Read bounded pages and reuse the canonical booking-calendar parser.
  let afterId: string | undefined;
  while (true) {
    const page = await db.activity.findMany({
      where: {
        ...dateOnlyFallbackWhere(now),
        ...scope,
        ...(afterId ? { AND: [{ id: { gt: afterId } }] } : {}),
      },
      orderBy: { id: "asc" },
      take: 50,
      select: { id: true, scheduleJson: true },
    });
    const match = page.find((row) => hasUpcomingCalendarDate(row.scheduleJson, now));
    if (match) return { id: match.id };
    if (page.length < 50) return null;
    afterId = page[page.length - 1].id;
  }
}

export type EventBookingQuotaInfo = "available" | "used" | "existing" | "unlimited";

/** Advisory editor snapshot only. The transactional write guard is authoritative. */
export async function getEventBookingQuotaInfo(
  db: QuotaReadDb, businessId: string | null | undefined, activityId?: string,
): Promise<EventBookingQuotaInfo | null> {
  if (!isEventBookingQuotaEnabled() || !businessId) return null;
  const now = new Date();
  if (await hasPaidBookingAccess(db, businessId, now)) return "unlimited";
  if (activityId && await activeEventBusinessId(db, activityId, now) === businessId) return "existing";
  return await findOtherActiveCalendarEvent(db, businessId, activityId, now) ? "used" : "available";
}

type QuotaSnapshot = { now: Date; activeBusinessId: string | null };

/**
 * Lock the event before reading its state. This keeps simultaneous submit/edit
 * requests for the same event from treating a draft as already active.
 * Call inside the same transaction as the event and session writes.
 */
export async function captureEventBookingQuotaState(
  tx: Prisma.TransactionClient, activityId: string,
): Promise<QuotaSnapshot | null> {
  if (!isEventBookingQuotaEnabled()) return null;
  await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;
  const now = new Date();
  return { now, activeBusinessId: await activeEventBusinessId(tx, activityId, now) };
}

/**
 * Reserve the free allowance atomically with publication/activation.
 * A pending moderation submission reserves the allowance too. Existing
 * active events are grandfathered when a paid plan expires; edits and
 * servicing existing bookings are never blocked solely by a downgrade.
 * New activations (including a finished event made active again) must qualify.
 */
export async function assertEventBookingQuotaAfterMutation(
  tx: Prisma.TransactionClient, activityId: string, before: QuotaSnapshot | null,
): Promise<void> {
  if (!before) return;
  const businessId = await activeEventBusinessId(tx, activityId, before.now);
  if (!businessId || businessId === before.activeBusinessId) return;

  // Serialize activations for a tenant. NO KEY UPDATE is compatible with FK
  // key-share locks from concurrent activity writes. Under PostgreSQL's
  // READ COMMITTED, the following queries see the preceding activation.
  await tx.$queryRaw`SELECT "id" FROM "Business" WHERE "id" = ${businessId} FOR NO KEY UPDATE`;
  if (await hasPaidBookingAccess(tx, businessId, before.now)) return;
  if (await findOtherActiveCalendarEvent(tx, businessId, activityId, before.now)) {
    throw new EventBookingQuotaError();
  }
}
