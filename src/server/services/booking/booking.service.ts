import { createHash } from "node:crypto";
/**
 * Booking Service
 * Единый command-layer для создания заявок на запись (BookingRequest).
 *
 * Поддерживает:
 * - Заявки на смены лагеря (offerId + campShiftId)
 * - Заявки на обычные предложения (offerId)
 * - Заявки на события (activityId)
 * - Заявки на места (placeId)
 */

import { resolveStandardSlotStart, standardResponseDeadline } from "@/lib/booking/standardResponseDeadline";
import prisma from "@/lib/prisma";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { isRequestOnlyFreeDateAllowed, requestOnlyAllowsFreeDate } from "@/lib/event/requestOnlyBookingDates";
import { getEventSeatPolicy, calculateEventSeatAvailability, getEventSeatError } from "@/lib/booking/eventSeatPolicy";
import { eventBookingSlotKey, getEventBookingSchedule } from "@/lib/event/eventBookingSchedule";
import { formatHHMM } from "@/lib/formatters/date";
import { reserveSlot, SlotReservationError } from "@/server/offers/reserveSlot";
import {
  isNewRequestPausedForProductType,
  isNewRequestSectionPaused,
  NEW_REQUESTS_PAUSED_MESSAGE,
} from "@/lib/release/newRequestPause";
import { isPartyProductType, partyTakesDirectRequest } from "@/lib/birthday/partyOfferCta";
import {
  assertGuestSeatLimit,
  classHoldMinutes,
  consumeGuestClassHoldQuota,
} from "./guestClassHoldPolicy";
import { isResourceWindowAvailable } from "@/server/offers/slotAvailability";
import {
  expireBookingUnitHolds, isAllocationOverlapError, lockBookingUnits,
} from "@/server/services/booking/resourceAllocation";
import { childScopeFor } from "@/server/family/familyAccess";
import { readClassGroupProfiles } from "@/lib/offers/offerClassContent";
import { businessNotificationRecipients } from "./businessNotificationRecipients";
import { notifyAdminsBookingCreated } from "./adminBookingAlerts.service";
import {
  BookingParticipantsError,
  BOOKING_MAX_ADULTS,
  BOOKING_MAX_CHILDREN,
  requestedProfileChildIds,
  resolveParticipants,
  type BookingChildInput,
  type ResolvedParticipants,
  type StoredBookingChild,
  parseStoredChildren,
} from "@/lib/booking/bookingParticipants";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import {
  BookingMode,
  BookingStatus,
  Prisma,
  PublicationType,
} from "@prisma/client";
import { notifyBookingCreated, notifyUserBookingSubmitted } from "@/server/services/notification.service";
import { ensureEventBookingPlanItem, lockPlanItemForBooking, resolveBookingPlanItem } from "@/server/family/planBooking.service";
import { trackBookingCreated } from "@/server/analytics/trackBookingEvent";
import {
  getActivityNotExpiredForPublicWhere,
  getPublicActivityDetailWhere,
  getPublicPublishedOfferWhere,
  getPublicPublishedPlaceWhere,
} from "@/server/public/publicContentVisibility";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CampShiftSnapshot {
  /** ID смены из JSON-массива Offer.campSessions */
  id: string;
  title?: string | null;
  dateFrom?: string | Date | null;
  dateTo?: string | Date | null;
}

export interface CreateCampShiftBookingInput {
  offerId: string;
  /** Snapshot выбранной смены */
  campShift: CampShiftSnapshot;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  /** Имя ребёнка */
  childName?: string | null;
  /** Возраст ребёнка (полных лет) */
  childAge?: number | null;
  comment?: string | null;
  /** Если пользователь авторизован */
  userId?: string | null;
}

export interface CreatePublicBookingInput {
  /** Internal consent workflow only; never trust it without transactional ownership checks. */
  reofferId?: string;
  publicationType: PublicationType;
  publicationId: string;
  selectedSessionId?: string | null;
  requestedDate?: string | Date | null;
  requestedTime?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerComment?: string | null;
  adultsCount?: number;
  childrenCount?: number;
  /** Состав группы (только EVENT): при наличии `childrenCount` и дети берутся отсюда. */
  children?: BookingChildInput[];
  userId?: string | null;
  /** Family Core M6: plan item the booking is made for (must be visible to the user). */
  planItemId?: string | null;
}

export interface CreateBookingResult {
  bookingId: string;
  status: BookingStatus;
}

interface BookingSideEffectsContext {
  bookingId: string;
  planItemId?: string | null;
  userId: string | null;
  entityType: "EVENT" | "OFFER" | "PLACE";
  entityId: string;
  entityTitle: string | null;
  cityId: string | null;
  ownerUserId: string | null;
  businessId: string | null;
  customerName: string;
  childName?: string | null;
  childAge?: number | null;
  offerId?: string | null;
  offerTitle?: string | null;
  activityId?: string | null;
  activityTitle?: string | null;
  placeId?: string | null;
  placeTitle?: string | null;
  campShiftId?: string | null;
  campShiftTitle?: string | null;
  campShiftDateFrom?: Date | null;
  campShiftDateTo?: Date | null;
}

// ─── Validation helpers ───────────────────────────────────────────────────────

const PHONE_RE = /^\+?[\d\s\-().]{7,20}$/;

function validatePhone(phone: string): boolean {
  return PHONE_RE.test(phone.trim());
}

function normalizeRequiredString(value: string, field: string, message: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new BookingValidationError(field, message);
  }
  return normalized;
}

function normalizeOptionalString(value?: string | null): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function normalizeRequestedDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BookingValidationError("requestedDate", "Некорректная дата");
  }
  return parsed;
}

function validateBookingCustomer(input: {
  customerName: string;
  customerPhone: string;
}) {
  const customerName = normalizeRequiredString(
    input.customerName,
    "customerName",
    "Имя обязательно",
  );
  const customerPhone = normalizeRequiredString(
    input.customerPhone,
    "customerPhone",
    "Телефон обязателен",
  );

  if (!validatePhone(customerPhone)) {
    throw new BookingValidationError("customerPhone", "Некорректный формат телефона");
  }

  return { customerName, customerPhone };
}

/**
 * Профильные дети читаются только под ACL семьи (`childScopeFor`) и только если в запросе
 * есть `childId`; гостю профиль недоступен. Один запрос в БД на заявку.
 */
async function resolvePublicParticipants(params: {
  adultsCount: number;
  children: BookingChildInput[];
  userId: string | null;
}): Promise<ResolvedParticipants> {
  const ids = requestedProfileChildIds(params.children);
  if (ids.length > 0 && !params.userId) {
    throw new BookingValidationError("children", "Профиль доступен только после входа");
  }
  const profileChildren = ids.length > 0 && params.userId
    ? await prisma.child.findMany({
        where: { AND: [await childScopeFor(params.userId), { id: { in: ids } }] },
        select: { id: true, name: true, birthDate: true },
      })
    : [];
  try {
    return resolveParticipants({ adultsCount: params.adultsCount, children: params.children, profileChildren });
  } catch (error) {
    if (error instanceof BookingParticipantsError) throw new BookingValidationError(error.field, error.message);
    throw error;
  }
}

/** Deadline already passed at creation (last-minute request) → no auto-cancel. */
function initialResponseDeadline(
  now: Date, data: Prisma.BookingRequestUncheckedCreateInput,
): Date | undefined {
  const start = resolveStandardSlotStart({
    startsAt: data.startsAt instanceof Date ? data.startsAt : null,
    requestedDate: data.requestedDate instanceof Date ? data.requestedDate : null,
    requestedTime: data.requestedTime ?? null,
  });
  const due = standardResponseDeadline(now, start);
  return due && due.getTime() > now.getTime() ? due : undefined;
}

async function createBookingWithInitialActivity(
  data: Prisma.BookingRequestUncheckedCreateInput,
  transaction?: Prisma.TransactionClient,
  actorId?: string,
): Promise<CreateBookingResult> {
  const now = new Date();
  // STANDARD NEW requests from clients get an auto-expiry deadline. Manual
  // (business-entered) and already-decided requests never expire by timer.
  const responseDueAt = data.responseDueAt !== undefined ? data.responseDueAt
    : (data.status ?? BookingStatus.NEW) === BookingStatus.NEW && data.source !== "MANUAL" &&
      (data.kind ?? "STANDARD") === "STANDARD"
      ? initialResponseDeadline(now, data)
      : undefined;
  async function create(tx: Prisma.TransactionClient) {
    // EVENT links are already locked by ensureEventBookingPlanItem. Other
    // standard publication bookings must not race deletion of the linked item.
    if (data.planItemId && data.publicationType !== PublicationType.EVENT && !await lockPlanItemForBooking(tx, data.planItemId)) {
      throw new BookingValidationError("planItemId", "Запись плана недоступна");
    }
    const booking = await tx.bookingRequest.create({
      data: { ...data, ...(responseDueAt ? { responseDueAt } : {}), lastActivityAt: now },
      select: { id: true, status: true },
    });
    await tx.bookingActivity.create({
      data: {
        bookingId: booking.id,
        type: "CREATED",
        actorType: actorId ? "BUSINESS" : "SYSTEM",
        actorId,
        payload: Prisma.JsonNull,
        createdAt: now,
      },
    });
    return { bookingId: booking.id, status: booking.status };
  }
  return transaction ? create(transaction) : prisma.$transaction(create);
}

async function triggerBookingCreatedSideEffects(context: BookingSideEffectsContext): Promise<void> {
  void trackBookingCreated({
    userId: context.userId,
    bookingId: context.bookingId,
    entityType: context.entityType,
    entityId: context.entityId,
    vertical: "CITY",
    cityId: context.cityId,
    metadata: {
      status: BookingStatus.NEW,
      shiftId: context.campShiftId ?? null,
      shiftTitle: context.campShiftTitle ?? null,
      source: "detail",
      surface: "web",
      // Family Core M6: lets the "make private" rule see another adult's booking.
      ...(context.planItemId ? { planItemId: context.planItemId } : {}),
    },
  }).catch((err) => console.error("[booking.service] analytics failed:", err));

  const promises: Promise<unknown>[] = [];
  // Authorized staff may have connected the Business Bot instead of the owner.
  // Notify active OWNER/MANAGER members too, with per-user dedup by bookingId.
  const members = context.businessId ? await prisma.businessMember.findMany({
    where: {
      businessId: context.businessId,
      isActive: true,
      role: { in: ["OWNER", "MANAGER"] },
      business: { operationalStatus: "ACTIVE" },
    },
    select: { userId: true },
  }).catch((error) => {
    console.error("[booking.service] business recipients lookup failed:", {
      bookingId: context.bookingId, error,
    });
    return [] as Array<{ userId: string }>;
  }) : [];
  const recipients = businessNotificationRecipients(context.ownerUserId, members);
  if (recipients.length === 0) {
    console.error("[booking.service] no business notification recipient:", {
      bookingId: context.bookingId, businessId: context.businessId,
    });
  }
  for (const recipientUserId of recipients) promises.push(notifyBookingCreated({
    ownerUserId: recipientUserId,
    bookingId: context.bookingId,
    waitForDelivery: true,
    offerId: context.offerId ?? null,
    offerTitle: context.offerTitle ?? null,
    activityId: context.activityId ?? null,
    activityTitle: context.activityTitle ?? null,
    placeId: context.placeId ?? null,
    placeTitle: context.placeTitle ?? null,
    campShiftId: context.campShiftId ?? null,
    campShiftTitle: context.campShiftTitle ?? null,
    campShiftDateFrom: context.campShiftDateFrom?.toISOString() ?? null,
    campShiftDateTo: context.campShiftDateTo?.toISOString() ?? null,
    customerName: context.customerName,
    childName: context.childName ?? null,
    childAge: context.childAge ?? null,
  }).catch((err) => {
    console.error("[booking.service] notifyBookingCreated failed:", { bookingId: context.bookingId, error: err });
  }));

  // Platform staff monitors all client bookings, irrespective of business access.
  // An admin alert is in-app only and never changes the booking's status.
  if (context.businessId) promises.push(notifyAdminsBookingCreated({
    bookingId: context.bookingId,
    businessId: context.businessId,
    publicationTitle: context.entityTitle,
  }).catch((error) => {
    console.error("[booking.service] admin booking alert failed:", { bookingId: context.bookingId, error });
  }));

  if (context.userId) promises.push(notifyUserBookingSubmitted({
    userId: context.userId,
    bookingId: context.bookingId,
    publicationTitle: context.entityTitle,
  }).catch((err) => {
    console.error("[booking.service] notifyUserBookingSubmitted failed:", { bookingId: context.bookingId, error: err });
  }));
  await Promise.all(promises);
}

async function logBookingCreatedAudit(params: {
  bookingId: string;
  status: BookingStatus;
  actorId?: string | null;
  actorRole: string;
  publicationType: PublicationType;
  entityType: "EVENT" | "OFFER" | "PLACE";
  entityId: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  metadata?: Prisma.InputJsonValue;
}) {
  await logAdminAudit({
    actorId: params.actorId ?? null,
    actorRole: params.actorRole,
    action: "BOOKING_CREATED",
    entityType: "BOOKING_REQUEST",
    entityId: params.bookingId,
    before: null,
    after: {
      status: params.status,
      publicationType: params.publicationType,
      entityType: params.entityType,
      entityId: params.entityId,
      businessId: params.businessId,
      // BookingRequest is the access-controlled source of truth for
      // customer contact. Audit must not duplicate PII into JSON history.
    },
    metadata: params.metadata ?? null,
  });
}

/**
 * Reserve an actual class session through the transactional slot engine.
 * Keeps the same audit/notifications/family link as regular public bookings.
 */
export async function createPublicClassSlotBooking(input: {
  offerId: string;
  classGroupId?: string | null;
  classTariffId?: string | null;
  selectedOptionIds?: string[];
  idempotencyKey?: string;
  startsAt: Date;
  endsAt: Date;
  seats: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerComment?: string | null;
  userId?: string | null;
  planItemId?: string | null;
  childId?: string | null;
  /** Trusted client IP (getTrustedClientIp) for guest hold quotas; never stored. */
  trustedIp?: string | null;
}): Promise<{ bookingId: string; requestNumber: number; holdUntil: Date; status: BookingStatus }> {
  if (isNewRequestSectionPaused("classes")) throw new NewRequestsPausedError();
  const { customerName, customerPhone } = validateBookingCustomer(input);
  const isGuest = !input.userId;
  assertGuestSeatLimit(isGuest, input.seats);
  const offer = await prisma.offer.findFirst({
    where: {
      id: input.offerId,
      ...getPublicPublishedOfferWhere(),
      productType: { in: ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] },
      bookingEnabled: true,
      bookingMode: { in: ["USE_PUBLICATION_DATES", "USE_PUBLICATION_SLOTS"] },
    },
    select: {
      id: true,
      title: true,
      place: { select: {
        cityId: true,
        ownerBusinessId: true,
        ownerBusiness: { select: { ownerUserId: true } },
      } },
    },
  });
  if (!offer?.place?.ownerBusinessId) {
    throw new BookingNotFoundError("Занятие недоступно для записи");
  }
  if (input.childId && (!input.userId || input.seats !== 1)) {
    throw new BookingValidationError("childId", "Выберите одного ребёнка для одного места");
  }
  const child = input.childId
    ? await prisma.child.findFirst({
        where: { id: input.childId, ...(await childScopeFor(input.userId!)) },
        select: { name: true, birthDate: true },
      })
    : null;
  if (input.childId && !child) {
    throw new BookingValidationError("childId", "Ребёнок недоступен");
  }
  const childAge = fullYearsAt(child?.birthDate ?? null, input.startsAt);
  const planLink = await resolveBookingPlanItem({
    userId: input.userId,
    planItemId: input.planItemId,
    publicationType: "OFFER",
    publicationId: offer.id,
    requestedDate: input.startsAt,
  });
  if (planLink.invalid) {
    throw new BookingValidationError("planItemId", "Запись плана недоступна");
  }

  if (isGuest) {
    // A network retry of the same submission is a replay, not a new hold.
    const replay = input.idempotencyKey
      ? await prisma.bookingRequest.findFirst({
          where: { slotIdempotencyKey: input.idempotencyKey, offerId: offer.id },
          select: { id: true },
        })
      : null;
    if (!replay) {
      await consumeGuestClassHoldQuota({ phone: customerPhone, trustedIp: input.trustedIp ?? null });
    }
  }

  const result = await reserveSlot({
    offerId: offer.id,
    classGroupId: input.classGroupId,
    classTariffId: input.classTariffId,
    selectedOptionIds: input.selectedOptionIds,
    idempotencyKey: input.idempotencyKey,
    childId: input.childId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    seats: input.seats,
    customerName,
    customerPhone,
    customerEmail: input.customerEmail,
    customerComment: input.customerComment,
    userId: input.userId,
    planItemId: planLink.planItemId,
    holdMinutes: classHoldMinutes(isGuest),
    childName: child?.name?.trim() || null,
    childAge,
  });

  if (!result.replayed) {
    await triggerBookingCreatedSideEffects({
    planItemId: planLink.planItemId,
    bookingId: result.bookingId,
    userId: input.userId ?? null,
    entityType: "OFFER",
    entityId: offer.id,
    entityTitle: offer.title,
    cityId: offer.place.cityId ?? null,
    ownerUserId: offer.place.ownerBusiness?.ownerUserId ?? null,
    businessId: offer.place.ownerBusinessId,
    customerName,
    childName: child?.name?.trim() || null,
    childAge,
    offerId: offer.id,
    offerTitle: offer.title,
  });
  await logBookingCreatedAudit({
    bookingId: result.bookingId,
    status: BookingStatus.NEW,
    actorId: input.userId ?? null,
    actorRole: input.userId ? "USER" : "ANONYMOUS",
    publicationType: PublicationType.OFFER,
    entityType: "OFFER",
    entityId: offer.id,
    businessId: offer.place.ownerBusinessId,
    customerName,
    customerPhone,
    customerEmail: normalizeOptionalString(input.customerEmail),
    metadata: { source: "public_class_slot", startsAt: input.startsAt.toISOString(), seats: input.seats },
  });
  }
  return { bookingId: result.bookingId, requestNumber: result.requestNumber, holdUntil: result.holdUntil, status: result.status };
}

/**
 * Заявка на занятие без выбора времени (способ «По заявке»): родитель выбирает группу, тариф и ребёнка.
 * Подписи и цена берутся из базы, а не из запроса; заявка приходит в тот же список заявок бизнеса.
 */
export async function createPublicClassRequest(input: {
  offerId: string;
  classGroupId?: string | null;
  classTariffId?: string | null;
  childId?: string | null;
  childName?: string | null;
  childAge?: number | null;
  /** День и время из расписания группы, «2027-01-05» и «17:00». */
  requestedDate?: string | null;
  requestedTime?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerComment?: string | null;
  idempotencyKey: string;
  userId?: string | null;
}): Promise<{ bookingId: string; requestNumber: number; status: BookingStatus }> {
  if (isNewRequestSectionPaused("classes")) throw new NewRequestsPausedError();
  const { customerName, customerPhone } = validateBookingCustomer(input);
  const offer = await prisma.offer.findFirst({
    where: {
      id: input.offerId,
      productType: { in: ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] },
      // Заявку принимает всё, кроме «без записи» и сайта организатора — и при выключенной онлайн-записи.
      AND: [
        getPublicPublishedOfferWhere(),
        { OR: [{ bookingMode: null }, { bookingMode: { in: ["REQUEST_ONLY", "USE_PUBLICATION_DATES", "USE_PUBLICATION_SLOTS"] } }] },
      ],
    },
    select: {
      id: true, title: true, productType: true, classAgeGroups: true, classGroupProfiles: true,
      ownerBusiness: { select: { id: true, ownerUserId: true } },
      place: { select: { cityId: true, ownerBusiness: { select: { id: true, ownerUserId: true } } } },
      classGroups: {
        where: { active: true },
        select: {
          id: true, title: true,
          tariffs: { where: { active: true }, select: { id: true, title: true, price: true, unit: true } },
        },
      },
    },
  });
  // Место главнее; у занятия только онлайн без места владелец записан в самом предложении.
  const business = offer?.place ? offer.place.ownerBusiness : offer?.ownerBusiness;
  if (!offer || !business) throw new BookingNotFoundError("Занятие недоступно для записи");

  const regular = offer.productType === "REGULAR_ACTIVITY";
  const group = regular ? offer.classGroups.find((item) => item.id === input.classGroupId) ?? null : null;
  if (regular && offer.classGroups.length > 0 && !group) {
    throw new BookingValidationError("classGroupId", "Выберите группу");
  }
  const tariffs = group?.tariffs.filter((item) => item.price.trim()) ?? [];
  const tariff = tariffs.find((item) => item.id === input.classTariffId) ?? null;
  if (tariffs.length > 0 && !tariff) throw new BookingValidationError("classTariffId", "Выберите тариф");

  const ages = group
    ? readClassGroupProfiles(offer.classGroupProfiles).find((item) => item.id === group.id)?.ageGroups ?? []
    : offer.classAgeGroups;
  const adultOnly = ages.length > 0 && ages.every((age) => age === "18+");
  let child: { name: string | null; age: number | null } | null = null;
  if (input.childId) {
    const profile = input.userId
      ? await prisma.child.findFirst({
          where: { AND: [await childScopeFor(input.userId), { id: input.childId }] },
          select: { name: true, birthDate: true },
        })
      : null;
    if (!profile) throw new BookingValidationError("childId", "Ребёнок недоступен");
    child = { name: normalizeOptionalString(profile.name), age: fullYearsAt(profile.birthDate, new Date()) };
  } else if (input.childAge != null) {
    child = { name: normalizeOptionalString(input.childName), age: input.childAge };
  }
  if (!child && !adultOnly) throw new BookingValidationError("childId", "Укажите ребёнка");

  // Повтор той же отправки (обрыв сети, двойной клик) возвращает уже созданную заявку.
  const requestHash = createHash("sha256").update(JSON.stringify({ ...input, customerPhone })).digest("hex");
  const findReplay = async () => {
    const previous = await prisma.bookingRequest.findFirst({
      where: { offerId: offer.id, slotIdempotencyKey: input.idempotencyKey },
      select: { id: true, requestNumber: true, status: true, slotRequestHash: true },
    });
    if (previous && previous.slotRequestHash !== requestHash) {
      throw new BookingValidationError("idempotencyKey", "Заявка уже отправлена. Обновите страницу");
    }
    return previous && { bookingId: previous.id, requestNumber: previous.requestNumber, status: previous.status };
  };
  const replay = await findReplay();
  if (replay) return replay;

  // Есть расписание — день и время берём только из него, нет — подойдёт любой будущий день.
  if (!regular || input.requestedDate || input.requestedTime) {
    const { loadClassCard } = await import("@/server/offers/classCard.service");
    const card = await loadClassCard(offer.id);
    if (!card || (card.action !== "REQUEST" && card.action !== "SLOTS")) {
      throw new BookingNotFoundError("Занятие недоступно для записи");
    }
    const slots = card.groups.find((item) => item.id === (group?.id ?? ""))?.upcoming ?? [];
    // The single-activity card exposes published sessions as the virtual group with id "".
    // If all of its published sessions elapsed/cancelled, do not offer arbitrary dates.
    const anyDay = slots.length === 0 && !card.hasPublishedSchedule && !input.requestedTime &&
      (!input.requestedDate || input.requestedDate >= getLocalDateKey(new Date()));
    if (!anyDay && !slots.some((slot) => slot.date === input.requestedDate && slot.time === input.requestedTime)) {
      throw new BookingValidationError("requestedDate", "Этот день уже недоступен. Выберите другой");
    }
  }

  const customerEmail = normalizeOptionalString(input.customerEmail);
  let result: CreateBookingResult;
  try {
    result = await createBookingWithInitialActivity({
      ...(input.requestedDate
        ? { requestedDate: new Date(`${input.requestedDate}T00:00:00.000Z`), requestedTime: input.requestedTime }
        : {}),
      businessId: business.id,
      userId: input.userId ?? undefined,
      publicationType: PublicationType.OFFER,
      offerId: offer.id,
      classGroupId: group?.id,
      classGroupTitle: group?.title,
      classTariffId: tariff?.id,
      classTariffTitle: tariff?.title,
      classTariffPrice: tariff?.price,
      classTariffUnit: tariff?.unit,
      customerName,
      customerPhone,
      customerEmail: customerEmail ?? undefined,
      customerComment: normalizeOptionalString(input.customerComment) ?? undefined,
      childName: child?.name ?? undefined,
      childAge: child?.age ?? undefined,
      adultsCount: child ? 0 : 1,
      childrenCount: child ? 1 : 0,
      slotIdempotencyKey: input.idempotencyKey,
      slotRequestHash: requestHash,
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const concurrent = await findReplay();
    if (!concurrent) throw error;
    return concurrent;
  }

  await triggerBookingCreatedSideEffects({
    bookingId: result.bookingId,
    userId: input.userId ?? null,
    entityType: "OFFER",
    entityId: offer.id,
    entityTitle: offer.title,
    cityId: offer.place?.cityId ?? null,
    ownerUserId: business.ownerUserId,
    businessId: business.id,
    customerName,
    childName: child?.name ?? null,
    childAge: child?.age ?? null,
    offerId: offer.id,
    offerTitle: offer.title,
  });
  await logBookingCreatedAudit({
    bookingId: result.bookingId,
    status: result.status,
    actorId: input.userId ?? null,
    actorRole: input.userId ? "USER" : "ANONYMOUS",
    publicationType: PublicationType.OFFER,
    entityType: "OFFER",
    entityId: offer.id,
    businessId: business.id,
    customerName,
    customerPhone,
    customerEmail,
    metadata: { source: "public_class_request" },
  });
  const { requestNumber } = await prisma.bookingRequest.findUniqueOrThrow({
    where: { id: result.bookingId }, select: { requestNumber: true },
  });
  return { ...result, requestNumber };
}

/** Полных лет на дату; `null` — дата рождения неизвестна или это не ребёнок. */
function fullYearsAt(birthDate: Date | null, date: Date): number | null {
  if (!birthDate) return null;
  let age = date.getUTCFullYear() - birthDate.getUTCFullYear();
  const month = date.getUTCMonth() - birthDate.getUTCMonth();
  if (month < 0 || (month === 0 && date.getUTCDate() < birthDate.getUTCDate())) age--;
  return age >= 0 && age <= 18 ? age : null;
}

// ─── Generic public booking ──────────────────────────────────────────────────

/**
 * Создаёт публичную заявку для EVENT / OFFER / PLACE.
 * Все публичные write-paths должны идти через этот command-layer.
 */
export function createPublicBooking(input: CreatePublicBookingInput): Promise<CreateBookingResult> {
  return createPublicationBooking(input);
}

export const manualRequestOfferWhere = {
  bookingMode: "REQUEST_ONLY", offerBooking: null, classGroups: { none: {} }, campProgramType: null,
} satisfies Prisma.OfferWhereInput;

export const manualScheduledOfferWhere = {
  bookingEnabled: true,
  bookingMode: { in: ["USE_PUBLICATION_DATES", "USE_PUBLICATION_SLOTS"] },
  productType: { in: ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] },
  offerBooking: { isNot: null },
} satisfies Prisma.OfferWhereInput;

type ManualBookingInput = Omit<CreatePublicBookingInput, "userId" | "planItemId"> & {
  status: "NEW" | "CONFIRMED";
  offerSlot?: { startsAt: string; endsAt: string; groupId?: string; tariffId?: string; unitId?: string };
  /** Only for an explicitly confirmed individual PLACE appointment, not a group session. */
  resourceReservation?: { bookingUnitId: string; startsAt: string; endsAt: string };
};

export async function createManualBooking(
  input: ManualBookingInput,
  context: { businessId: string; actorId: string; requestKey: string },
): Promise<CreateBookingResult> {
  const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${context.businessId + ":" + context.requestKey}, 0))`;
    const previous = await tx.bookingRequest.findUnique({
      where: { businessId_manualRequestKey: { businessId: context.businessId, manualRequestKey: context.requestKey } },
      select: { id: true, status: true, manualRequestHash: true },
    });
    if (previous) {
      if (previous.manualRequestHash !== hash) throw new BookingValidationError("requestKey", "Ключ уже использован для другой записи");
      return { bookingId: previous.id, status: previous.status };
    }
    if (input.resourceReservation) {
      // Group EVENT / OFFER sessions are session-owned, not one EXCLUSIVE
      // reservation for each attendee. Restrict this phase to individual PLACE
      // appointments with an explicit unit and a full agreed time interval.
      if (input.publicationType !== PublicationType.PLACE || input.offerSlot ||
          input.status !== BookingStatus.CONFIRMED) {
        throw new BookingValidationError("resourceReservation", "Ресурс можно занять только для подтверждённой индивидуальной записи на место");
      }
      const { bookingUnitId, startsAt, endsAt } = input.resourceReservation;
      const start = new Date(startsAt);
      const end = new Date(endsAt);
      const checkedAt = new Date();
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
          start <= checkedAt || end <= start || end.getTime() - start.getTime() > 86_400_000) {
        throw new BookingValidationError("resourceReservation", "Укажите будущий интервал не длиннее суток");
      }

      // Preserve the globally ordered row-lock protocol also used by
      // reserveSlot, party confirmations and manual CalendarBlock writes.
      if (!await lockBookingUnits(tx, context.businessId, [bookingUnitId])) {
        throw new BookingValidationError("resourceReservation", "Ресурс не принадлежит вашему бизнесу");
      }
      await expireBookingUnitHolds(tx, [bookingUnitId]);
      // All existing resource editors enforce prep/cleanup <= 240 minutes.
      // Query only windows that can overlap this booking's occupied interval.
      // BookingUnit, CalendarBlock and BookingAllocation have matching indexes;
      // loading a unit's entire historical occupancy would grow unbounded.
      const occupancyFrom = new Date(start.getTime() - 240 * 60_000);
      const occupancyTo = new Date(end.getTime() + 240 * 60_000);
      const exceptionFrom = new Date(Date.UTC(
        start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() - 2,
      ));
      const exceptionTo = new Date(Date.UTC(
        end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 2,
      ));
      const unit = await tx.bookingUnit.findFirst({
        where: {
          id: bookingUnitId, businessId: context.businessId,
          status: "ACTIVE", type: "EXCLUSIVE",
        },
        include: {
          rules: true,
          exceptions: { where: { date: { gte: exceptionFrom, lte: exceptionTo } } },
          blocks: {
            where: { blockStart: { lt: occupancyTo }, blockEnd: { gt: occupancyFrom } },
          },
          allocations: {
            where: {
              status: { in: ["HELD", "CONFIRMED"] },
              blockStart: { lt: occupancyTo }, blockEnd: { gt: occupancyFrom },
            },
          },
        },
      });
      if (!unit || (unit.placeId !== null && unit.placeId !== input.publicationId)) {
        throw new BookingValidationError("resourceReservation", "Ресурс недоступен для выбранного места");
      }
      const date = getLocalDateKey(start, unit.timezone);
      const time = formatHHMM(start, unit.timezone);
      if ((input.requestedDate && getLocalDateKey(normalizeRequestedDate(input.requestedDate)!, unit.timezone) !== date) ||
          (input.requestedTime && input.requestedTime !== time)) {
        throw new BookingValidationError("resourceReservation", "Дата и время записи не соответствуют выбранному интервалу");
      }
      const availabilityUnit = {
        id: unit.id, timezone: unit.timezone,
        prepMinutes: unit.prepMinutes, cleanupMinutes: unit.cleanupMinutes,
        stepMinutes: unit.stepMinutes, minDurationMinutes: unit.minDurationMinutes,
        rules: unit.rules.map(({ weekday, startMinutes, endMinutes }) => ({ weekday, startMinutes, endMinutes })),
        exceptions: unit.exceptions.map(({ date, kind, startMinutes, endMinutes }) => ({
          date: date.toISOString().slice(0, 10), kind, startMinutes, endMinutes,
        })),
        blocks: unit.blocks.map(({ blockStart, blockEnd }) => ({ blockStart, blockEnd })),
        allocations: unit.allocations.map(({ blockStart, blockEnd, status, expiresAt }) => ({
          blockStart, blockEnd, status: status as "HELD" | "CONFIRMED", expiresAt,
        })),
      };
      if (!isResourceWindowAvailable(availabilityUnit, start, end, new Date())) {
        throw new SlotReservationError("SLOT_UNAVAILABLE", "Ресурс занят или недоступен в выбранное время");
      }

      // The request, explicit physical window and allocation commit or roll
      // back together. Never use CalendarBlock to impersonate a client booking.
      const result = await createPublicationBooking({
        ...input, requestedDate: date, requestedTime: time,
      }, { ...context, tx, hash, status: input.status });
      await tx.bookingRequest.update({
        where: { id: result.bookingId }, data: { startsAt: start, endsAt: end },
      });
      try {
        await tx.bookingAllocation.create({
          data: {
            bookingRequestId: result.bookingId, bookingUnitId: unit.id,
            blockStart: new Date(start.getTime() - unit.prepMinutes * 60_000),
            blockEnd: new Date(end.getTime() + unit.cleanupMinutes * 60_000),
            status: "CONFIRMED",
          },
        });
      } catch (error) {
        if (isAllocationOverlapError(error)) {
          throw new SlotReservationError("SLOT_UNAVAILABLE", "Время уже занято другим заказом");
        }
        throw error;
      }
      return result;
    }
    if (input.offerSlot && input.publicationType === PublicationType.OFFER) {
      const offer = await tx.offer.findFirst({
        where: { ...getPublicPublishedOfferWhere(), ...manualScheduledOfferWhere, id: input.publicationId, place: { ownerBusinessId: context.businessId } },
        select: { id: true },
      });
      if (!offer) throw new BookingNotFoundError("Предложение недоступно для записи");
      const { customerName, customerPhone } = validateBookingCustomer(input);
      const adultsCount = input.adultsCount ?? 1;
      const childrenCount = input.childrenCount ?? 0;
      const slot = input.offerSlot;
      const result = await reserveSlot({
        offerId: offer.id, startsAt: new Date(slot.startsAt), endsAt: new Date(slot.endsAt),
        classGroupId: slot.groupId, classTariffId: slot.tariffId, unitId: slot.unitId,
        seats: adultsCount + childrenCount, customerName, customerPhone,
        customerEmail: input.customerEmail, customerComment: input.customerComment,
      }, { ...context, tx, hash, status: input.status, adultsCount, childrenCount });
      return { bookingId: result.bookingId, status: result.status };
    }
    return createPublicationBooking(input, { ...context, hash, status: input.status, tx });
  }, { timeout: 30_000 });
}

async function createPublicationBooking(
  input: CreatePublicBookingInput,
  manual?: { businessId: string; actorId: string; requestKey: string; hash: string; status: "NEW" | "CONFIRMED"; tx: Prisma.TransactionClient },
): Promise<CreateBookingResult> {
  const db = manual?.tx ?? prisma;
  const source = manual ? { source: "MANUAL" as const, manualRequestKey: manual.requestKey, manualRequestHash: manual.hash } : {};
  const status = manual?.status ?? BookingStatus.NEW;
  const { customerName, customerPhone } = validateBookingCustomer(input);
  const customerEmail = normalizeOptionalString(input.customerEmail);
  const customerComment = normalizeOptionalString(input.customerComment);
  const requestedDate = normalizeRequestedDate(input.requestedDate);
  const requestedTime = normalizeOptionalString(input.requestedTime);
  let adultsCount = input.adultsCount ?? 1;
  let childrenCount = input.childrenCount ?? 0;
  let participantChildren: StoredBookingChild[] | null = null;

  if (input.children !== undefined) {
    if (manual || input.publicationType !== PublicationType.EVENT) {
      throw new BookingValidationError("children", "Состав группы доступен только для событий");
    }
    const resolved = await resolvePublicParticipants({
      adultsCount,
      children: input.children,
      userId: input.userId ?? null,
    });
    adultsCount = resolved.adultsCount;
    childrenCount = resolved.childrenCount;
    participantChildren = resolved.children;
  }

  if (adultsCount < 0) {
    throw new BookingValidationError("adultsCount", "Количество взрослых не может быть отрицательным");
  }
  if (childrenCount < 0) {
    throw new BookingValidationError("childrenCount", "Количество детей не может быть отрицательным");
  }
  if (adultsCount + childrenCount < 1) {
    throw new BookingValidationError("adultsCount", "Нужно указать хотя бы одного участника");
  }
  // Public EVENT bookings always obey the family-size limit, including the
  // legacy count-only API payload. Manual bookings retain business controls.
  if (!manual && input.publicationType === PublicationType.EVENT) {
    if (!Number.isSafeInteger(adultsCount) || adultsCount > BOOKING_MAX_ADULTS) {
      throw new BookingValidationError("adultsCount", `Не больше ${BOOKING_MAX_ADULTS} взрослых в одной заявке`);
    }
    if (!Number.isSafeInteger(childrenCount) || childrenCount > BOOKING_MAX_CHILDREN) {
      throw new BookingValidationError("childrenCount", `Не больше ${BOOKING_MAX_CHILDREN} детей в одной заявке`);
    }
  }

  // Event occurrences are auto-linked only after locking the Activity and
  // resolving the persisted session date/time. An early day-only match would
  // bypass ensureEventBookingPlanItem and preserve a stale saved time.
  const planLink = manual || (input.publicationType === PublicationType.EVENT && !input.planItemId)
    ? { planItemId: null, invalid: false }
    : await resolveBookingPlanItem({
    userId: input.userId,
    planItemId: input.planItemId,
    publicationType: input.publicationType,
    publicationId: input.publicationId,
    requestedDate: requestedDate ?? null,
  });
  if (planLink.invalid) {
    throw new BookingValidationError("planItemId", "Запись плана недоступна");
  }

  if (input.reofferId && (manual || input.publicationType !== PublicationType.EVENT || !input.userId)) {
    throw new BookingValidationError("reofferId", "Повторное предложение недоступно");
  }

  if (input.selectedSessionId && input.publicationType !== PublicationType.EVENT) {
    throw new BookingValidationError(
      "selectedSessionId",
      "Слоты доступны только для событий",
    );
  }

  if (input.publicationType === PublicationType.EVENT) {
    async function createEvent(tx: Prisma.TransactionClient) {
      // Serialize capacity and duplicate checks for the same event. Read the
      // booking configuration after obtaining the lock used by event edits.
      await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${input.publicationId}
        ${manual ? Prisma.sql`AND "businessId" = ${manual.businessId}` : Prisma.empty} FOR UPDATE`;
      const activity = await tx.activity.findFirst({
        where: {
          AND: [
            getPublicActivityDetailWhere(),
            // Public requests only for events that still happen: a session from today on (day-level
            // bookings for today stay open) or an ongoing schedule. Undated events keep accepting requests.
            ...(manual ? [] : [{ OR: [
              getActivityNotExpiredForPublicWhere(localWallClockToUtc(getLocalDateKey(), "00:00")),
              { sessions: { none: {} } },
            ] }]),
          ],
          id: input.publicationId,
          type: "EVENT",
          ...(manual ? { businessId: manual.businessId } : {}),
        },
        select: {
          id: true,
          title: true,
          coverImageUrl: true,
          cityId: true,
          placeId: true,
          bookingEnabled: true,
          bookingMode: true,
          bookingCapacityPerSlot: true,
          scheduleJson: true,
          scheduleMode: true,
          businessId: true,
          business: { select: { ownerUserId: true } },
        },
      });

      if (!activity) {
        // Only on the failure path: tell a visitor that the event is over instead of "unavailable".
        const past = manual ? null : await tx.activity.findFirst({
          where: { ...getPublicActivityDetailWhere(), id: input.publicationId, type: "EVENT" },
          select: { id: true },
        });
        if (past) throw new BookingValidationError("publicationId", "Это событие уже прошло");
        throw new BookingNotFoundError("Событие недоступно для записи");
      }
      // The event is locked first; reoffer is locked second. This preserves the
      // same lock order as capacity changes and makes consent+creation atomic.
      if (input.reofferId) {
        await tx.$queryRaw`SELECT "id" FROM "BookingReoffer" WHERE "id" = ${input.reofferId} FOR UPDATE`;
        const invitation = await tx.bookingReoffer.findUnique({
          where: { id: input.reofferId },
          include: { originalBooking: true },
        });
        const original = invitation?.originalBooking;
        if (!invitation || !original || invitation.status !== "OFFERED" ||
            invitation.expiresAt <= new Date() || invitation.customerUserId !== input.userId ||
            invitation.activityId !== activity.id || invitation.businessId !== activity.businessId ||
            original.status !== BookingStatus.REJECTED || original.userId !== input.userId ||
            original.businessId !== activity.businessId || original.activityId !== activity.id ||
            original.customerName !== customerName || original.customerPhone !== customerPhone ||
            original.adultsCount !== adultsCount || original.childrenCount !== childrenCount ||
            original.selectedSessionId !== (input.selectedSessionId ?? null) ||
            (original.requestedDate?.toISOString().slice(0, 10) ?? null) !== (requestedDate?.toISOString().slice(0, 10) ?? null) ||
            (original.requestedTime ?? null) !== (requestedTime ?? null)) {
          throw new BookingValidationError("reofferId", "Предложение истекло или недоступно");
        }
        participantChildren = parseStoredChildren(original.participantChildren);
      }
      if (!activity.bookingEnabled || !activity.businessId) {
        throw new BookingValidationError("publicationId", "Запись недоступна для этого события");
      }
      if (activity.bookingMode === BookingMode.USE_PUBLICATION_SLOTS && !input.selectedSessionId) {
        throw new BookingValidationError("selectedSessionId", "Нужно выбрать слот");
      }
      if (activity.bookingMode === BookingMode.USE_PUBLICATION_DATES && !requestedDate) {
        throw new BookingValidationError("requestedDate", "Нужно выбрать дату");
      }

      if (manual && activity.bookingMode === BookingMode.REQUEST_ONLY && (requestedDate || requestedTime || input.selectedSessionId)) {
        throw new BookingValidationError("requestedDate", "Для заявки дата и время не указываются");
      }
      // A public request always names a date (decision 2026-12-08): one of the
      // upcoming sessions, or, for an open-ended schedule without sessions, a
      // day within the request horizon. The event page offers exactly these.
      let requestOnlyFreeDate = false;
      if (!manual && activity.bookingMode === BookingMode.REQUEST_ONLY && !input.selectedSessionId) {
        const upcomingSessions = await tx.activitySession.count({
          where: { activityId: activity.id, withdrawnAt: null, startsAt: { gt: new Date() }, OR: [{ isSaleOpen: true }, { isSaleOpen: null }] },
        });
        const dateKey = requestedDate?.toISOString().slice(0, 10) ?? "";
        if (!requestOnlyAllowsFreeDate(activity.scheduleMode, upcomingSessions)) {
          throw new BookingValidationError(
            upcomingSessions > 0 ? "selectedSessionId" : "requestedDate",
            upcomingSessions > 0 ? "Выберите дату и время" : "Нет доступных дат для записи",
          );
        }
        if (!dateKey) throw new BookingValidationError("requestedDate", "Выберите дату");
        if (!isRequestOnlyFreeDateAllowed(dateKey, getLocalDateKey())) {
          throw new BookingValidationError("requestedDate", "Дата недоступна для записи");
        }
        requestOnlyFreeDate = true;
      }
      let date = requestedDate;
      let time = requestOnlyFreeDate ? null : requestedTime;
      let capacity: number | undefined;
      let slotStart: Date | undefined;
      const schedule = activity.scheduleJson as Record<string, unknown> | null;
      const configuredCalendar = getEventBookingSchedule(schedule, activity.bookingMode);
      // The public CTA and the write path must validate the same stored
      // slots, including legacy booking calendars with no participationMode.
      // A REQUEST_ONLY simple-booking event has no separate calendar: its public
      // dates are the event's own sessions, validated by session ID above.
      const wizardCalendar = schedule?.participationMode === "time-slots" ||
        (schedule?.participationMode === "simple-booking" && activity.bookingMode !== BookingMode.REQUEST_ONLY) ||
        (activity.bookingMode !== BookingMode.REQUEST_ONLY && configuredCalendar.size > 0);
      if (wizardCalendar && activity.bookingMode === BookingMode.USE_PUBLICATION_DATES) {
        const dateKey = date?.toISOString().slice(0, 10) ?? "";
        const day = configuredCalendar.get(eventBookingSlotKey(dateKey, ""));
        if (!day || dateKey < getLocalDateKey() || input.selectedSessionId || time) {
          throw new BookingValidationError("requestedDate", "Дата недоступна для записи");
        }
        date = new Date(dateKey);
        capacity = day.capacity ?? activity.bookingCapacityPerSlot ?? undefined;
      } else if (manual && activity.bookingMode === BookingMode.USE_PUBLICATION_DATES) {
        const dateKey = date?.toISOString().slice(0, 10) ?? "";
        if (!dateKey || dateKey < getLocalDateKey() || input.selectedSessionId || time) {
          throw new BookingValidationError("requestedDate", "Дата недоступна для записи");
        }
        const session = await tx.activitySession.findFirst({
          where: {
            activityId: activity.id, withdrawnAt: null, OR: [{ isSaleOpen: null }, { isSaleOpen: true }],
            startsAt: { gte: localWallClockToUtc(dateKey, "00:00"), lt: localWallClockToUtc(addDaysLocal(dateKey, 1), "00:00"), gt: new Date() },
          },
          select: { id: true },
        });
        if (!session) throw new BookingValidationError("requestedDate", "Дата недоступна для записи");
        capacity = activity.bookingCapacityPerSlot ?? undefined;
      } else if (input.selectedSessionId) {
        const session = await tx.activitySession.findFirst({
          where: {
            id: input.selectedSessionId,
            activityId: activity.id,
            withdrawnAt: null,
            startsAt: { gt: new Date() },
            OR: [{ isSaleOpen: null }, { isSaleOpen: true }],
          },
          select: { startsAt: true },
        });
        if (!session) throw new BookingValidationError("selectedSessionId", "Слот недоступен");
        const localDate = getLocalDateKey(session.startsAt);
        const localTime = formatHHMM(session.startsAt);
        const slot = configuredCalendar.get(eventBookingSlotKey(localDate, localTime));
        if (wizardCalendar && !slot) {
          throw new BookingValidationError("selectedSessionId", "Слот недоступен для записи");
        }
        if ((date && date.toISOString().slice(0, 10) !== localDate) || (time && time !== localTime)) {
          throw new BookingValidationError("selectedSessionId", "Дата или время не соответствуют слоту");
        }
        date = new Date(localDate);
        time = localTime;
        slotStart = localWallClockToUtc(localDate, localTime);
        capacity = slot?.capacity ?? activity.bookingCapacityPerSlot ?? undefined;
      }

      const active: Prisma.BookingRequestWhereInput = {
        activityId: activity.id,
        publicationType: PublicationType.EVENT,
        status: { in: [BookingStatus.NEW, BookingStatus.CONFIRMED] },
        ...(slotStart ? {
          OR: [
            { session: { startsAt: { gte: slotStart, lt: new Date(slotStart.getTime() + 60_000) } } },
            { requestedDate: date, requestedTime: time },
          ],
        } : { selectedSessionId: null, requestedDate: date, requestedTime: time }),
      };
      const duplicate = await tx.bookingRequest.findFirst({
        where: { ...active, customerPhone },
        select: { id: true },
      });
      if (duplicate) {
        throw new BookingValidationError("customerPhone", "Заявка на эту запись уже существует");
      }
      const seatPolicy = getEventSeatPolicy(activity.scheduleJson);
      // Reoffers promise an existing, measurable event slot. The ordinary
      // command also supports unlimited/undated enquiries, so constrain this
      // consent path using the configuration already read under Activity lock.
      if (input.reofferId && (
        (activity.bookingMode !== BookingMode.USE_PUBLICATION_DATES && activity.bookingMode !== BookingMode.USE_PUBLICATION_SLOTS) ||
        (capacity == null && seatPolicy.mode !== "SEPARATE")
      )) {
        throw new BookingValidationError("reofferId", "Для повторной записи больше нельзя проверить свободное место");
      }

      if (capacity !== undefined || seatPolicy.mode === "SEPARATE") {
        const { _sum } = await tx.bookingRequest.aggregate({
          where: active,
          _sum: { adultsCount: true, childrenCount: true },
        });
        const availability = calculateEventSeatAvailability({
          policy: seatPolicy, capacity,
          usedAdults: _sum.adultsCount ?? 0,
          usedChildren: _sum.childrenCount ?? 0,
        });
        const error = getEventSeatError(availability, adultsCount, childrenCount, seatPolicy.mode);
        if (error) throw new BookingValidationError("participants", error);
      } else {
        const error = getEventSeatError(null, adultsCount, childrenCount, seatPolicy.mode);
        if (error) throw new BookingValidationError("participants", error);
      }

      const linkedPlanItemId = manual ? null : await ensureEventBookingPlanItem(tx, {
        userId: input.userId,
        activityId: activity.id,
        // Every public request now names a date, so it lands in the plan too.
        date,
        startsAt: slotStart ?? null,
        title: activity.title,
        coverImageUrl: activity.coverImageUrl,
        linkedPlanItemId: planLink.planItemId,
      });
      if (planLink.planItemId && !linkedPlanItemId) {
        throw new BookingValidationError("planItemId", "Запись плана недоступна");
      }
      const result = await createBookingWithInitialActivity({
        planItemId: linkedPlanItemId ?? undefined,
        businessId: activity.businessId,
        userId: input.userId ?? undefined,
        publicationType: PublicationType.EVENT,
        activityId: activity.id,
        placeId: activity.placeId ?? undefined,
        selectedSessionId: input.selectedSessionId ?? undefined,
        requestedDate: date ?? undefined,
        requestedTime: time ?? undefined,
        customerName,
        customerPhone,
        customerEmail: customerEmail ?? undefined,
        customerComment: customerComment ?? undefined,
        adultsCount,
        childrenCount,
        // Совместимость: одиночные поля заполняем первым ребёнком.
        ...(participantChildren && participantChildren.length > 0 ? {
          participantChildren,
          childName: participantChildren[0]!.name ?? undefined,
          childAge: participantChildren[0]!.age ?? undefined,
        } : {}),
        status,
        ...source,
      }, tx, manual?.actorId);
      if (input.reofferId) {
        await tx.bookingReoffer.update({
          where: { id: input.reofferId },
          data: { status: "ACCEPTED", acceptedAt: new Date(), newBookingId: result.bookingId },
        });
      }
      return { activity: { ...activity, businessId: activity.businessId }, result, linkedPlanItemId };
    }
    const { activity, result, linkedPlanItemId } = manual ? await createEvent(manual.tx) : await prisma.$transaction(createEvent);
    if (manual) return result;

    await triggerBookingCreatedSideEffects({
      planItemId: linkedPlanItemId,
      bookingId: result.bookingId,
      userId: input.userId ?? null,
      entityType: "EVENT",
      entityId: activity.id,
      entityTitle: activity.title,
      cityId: activity.cityId ?? null,
      ownerUserId: activity.business?.ownerUserId ?? null,
      businessId: activity.businessId,
      customerName,
      activityId: activity.id,
      activityTitle: activity.title,
      placeId: activity.placeId ?? null,
    });

    await logBookingCreatedAudit({
      bookingId: result.bookingId,
      status: result.status,
      actorId: input.userId ?? null,
      actorRole: input.userId ? "USER" : "ANONYMOUS",
      publicationType: PublicationType.EVENT,
      entityType: "EVENT",
      entityId: activity.id,
      businessId: activity.businessId,
      customerName,
      customerPhone,
      customerEmail,
      metadata: {
        source: "public_booking",
      },
    });

    return result;
  }

  if (input.publicationType === PublicationType.OFFER) {
    const offer = await db.offer.findFirst({
      where: {
        id: input.publicationId,
        ...(manual
          ? getPublicPublishedOfferWhere()
          : getPublicPublishedOfferWhere()),
        ...(manual ? {
          place: { ownerBusinessId: manual.businessId },
          ...manualRequestOfferWhere,
        } : {}),
      },
      select: {
        id: true,
        title: true,
        productType: true,
        bookingEnabled: true,
        bookingMode: true,
        placeId: true,
        place: {
          select: {
            cityId: true,
            ownerBusinessId: true,
            ownerBusiness: {
              select: {
                ownerUserId: true,
              },
            },
          },
        },
      },
    });

    if (!offer) {
      throw new BookingNotFoundError("Предложение недоступно для записи");
    }
    // Manual entries by the business are not new public requests.
    if (!manual && isNewRequestPausedForProductType(offer.productType)) {
      throw new NewRequestsPausedError();
    }
    // A party offer takes a separate request without booking settings, as the builder does.
    const partyRequest = !manual && isPartyProductType(offer.productType) && partyTakesDirectRequest(offer.bookingMode);
    if (!offer.bookingEnabled && !partyRequest) {
      throw new BookingValidationError("publicationId", "Запись недоступна для этого предложения");
    }
    if (!offer.place?.ownerBusinessId) {
      throw new BookingValidationError("publicationId", "Бизнес-аккаунт не найден для этого предложения");
    }
    if (offer.bookingMode === BookingMode.USE_PUBLICATION_SLOTS && !partyRequest && !input.selectedSessionId) {
      throw new BookingValidationError("selectedSessionId", "Нужно выбрать слот");
    }
    if (offer.bookingMode === BookingMode.USE_PUBLICATION_DATES && !requestedDate) {
      throw new BookingValidationError("requestedDate", "Нужно выбрать дату");
    }
    if (input.selectedSessionId) {
      throw new BookingValidationError(
        "selectedSessionId",
        "Слоты доступны только для событий",
      );
    }

    const result = await createBookingWithInitialActivity({
      planItemId: planLink.planItemId ?? undefined,
      businessId: offer.place.ownerBusinessId,
      userId: input.userId ?? undefined,
      publicationType: PublicationType.OFFER,
      offerId: offer.id,
      requestedDate: requestedDate ?? undefined,
      requestedTime: requestedTime ?? undefined,
      customerName,
      customerPhone,
      customerEmail: customerEmail ?? undefined,
      customerComment: customerComment ?? undefined,
      adultsCount,
      childrenCount,
      status,
      ...source,
    }, manual?.tx, manual?.actorId);
    if (manual) return result;

    await triggerBookingCreatedSideEffects({
      planItemId: planLink.planItemId,
      bookingId: result.bookingId,
      userId: input.userId ?? null,
      entityType: "OFFER",
      entityId: offer.id,
      entityTitle: offer.title,
      cityId: offer.place.cityId ?? null,
      ownerUserId: offer.place.ownerBusiness?.ownerUserId ?? null,
      businessId: offer.place.ownerBusinessId,
      customerName,
      offerId: offer.id,
      offerTitle: offer.title,
    });

    await logBookingCreatedAudit({
      bookingId: result.bookingId,
      status: result.status,
      actorId: input.userId ?? null,
      actorRole: input.userId ? "USER" : "ANONYMOUS",
      publicationType: PublicationType.OFFER,
      entityType: "OFFER",
      entityId: offer.id,
      businessId: offer.place.ownerBusinessId,
      customerName,
      customerPhone,
      customerEmail,
      metadata: {
        source: "public_booking",
      },
    });

    return result;
  }

  const place = await db.place.findFirst({
    where: {
      id: input.publicationId,
      ...getPublicPublishedPlaceWhere(),
      ...(manual ? { ownerBusinessId: manual.businessId } : {}),
    },
    select: {
      id: true,
      title: true,
      cityId: true,
      bookingEnabled: true,
      ownerBusinessId: true,
      ownerBusiness: {
        select: {
          ownerUserId: true,
        },
      },
    },
  });

  if (!place) {
    throw new BookingNotFoundError("Место недоступно для записи");
  }
  if (!place.bookingEnabled) {
    throw new BookingValidationError("publicationId", "Запись недоступна для этого места");
  }
  if (!place.ownerBusinessId) {
    throw new BookingValidationError("publicationId", "Бизнес-аккаунт не найден для этого места");
  }
  if (input.selectedSessionId) {
    throw new BookingValidationError(
      "selectedSessionId",
      "Слоты доступны только для событий",
    );
  }

  const result = await createBookingWithInitialActivity({
    planItemId: planLink.planItemId ?? undefined,
    businessId: place.ownerBusinessId,
    userId: input.userId ?? undefined,
    publicationType: PublicationType.PLACE,
    placeId: place.id,
    requestedDate: requestedDate ?? undefined,
    requestedTime: requestedTime ?? undefined,
    customerName,
    customerPhone,
    customerEmail: customerEmail ?? undefined,
    customerComment: customerComment ?? undefined,
    adultsCount,
    childrenCount,
    status,
    ...source,
  }, manual?.tx, manual?.actorId);
  if (manual) return result;

  await triggerBookingCreatedSideEffects({
    planItemId: planLink.planItemId,
    bookingId: result.bookingId,
    userId: input.userId ?? null,
    entityType: "PLACE",
    entityId: place.id,
    entityTitle: place.title,
    cityId: place.cityId ?? null,
    ownerUserId: place.ownerBusiness?.ownerUserId ?? null,
    businessId: place.ownerBusinessId,
    customerName,
    placeId: place.id,
    placeTitle: place.title,
    });

    await logBookingCreatedAudit({
      bookingId: result.bookingId,
      status: result.status,
      actorId: input.userId ?? null,
      actorRole: input.userId ? "USER" : "ANONYMOUS",
      publicationType: PublicationType.PLACE,
      entityType: "PLACE",
      entityId: place.id,
      businessId: place.ownerBusinessId,
      customerName,
      customerPhone,
      customerEmail,
      metadata: {
        source: "public_booking",
      },
    });

    return result;
  }

// ─── Camp shift booking ───────────────────────────────────────────────────────

/**
 * Создаёт заявку на конкретную смену лагеря.
 *
 * Проверяет:
 * 1. Offer существует и публично доступен
 * 2. Offer является лагерем (campProgramType задан)
 * 3. Смена с переданным id присутствует в Offer.campSessions
 * 4. Обязательные поля заполнены
 *
 * Не списывает места (capacity check — фаза 2).
 */
export async function createCampShiftBooking(
  input: CreateCampShiftBookingInput,
): Promise<CreateBookingResult> {
  // Camps: own release flag, the «Занятия» kill switch (owner decision: enabled together).
  if (isNewRequestSectionPaused("camps")) throw new NewRequestsPausedError();
  const { customerName, customerPhone } = validateBookingCustomer(input);

  if (!input.campShift.id) {
    throw new BookingValidationError("campShiftId", "Не выбрана смена");
  }

  const offer = await prisma.offer.findFirst({
    where: {
      id: input.offerId,
      ...getPublicPublishedOfferWhere(),
    },
    select: {
      id: true,
      title: true,
      bookingEnabled: true,
      campProgramType: true,
      campSessions: true,
      placeId: true,
      place: {
        select: {
          cityId: true,
          ownerBusinessId: true,
          ownerBusiness: {
            select: {
              ownerUserId: true,
            },
          },
        },
      },
    },
  });

  if (!offer) {
    throw new BookingNotFoundError("Предложение недоступно для записи");
  }
  if (!offer.bookingEnabled) {
    throw new BookingValidationError("offerId", "Запись недоступна для этого предложения");
  }
  if (!offer.campProgramType) {
    throw new BookingValidationError("offerId", "Предложение не является лагерем");
  }

  const businessId = offer.place?.ownerBusinessId;
  if (!businessId) {
    throw new BookingValidationError("offerId", "Бизнес-аккаунт не найден для этого предложения");
  }

  const sessions = parseCampSessions(offer.campSessions);
  const shift = sessions.find((session) => session.id === input.campShift.id);
  if (!shift) {
    throw new BookingValidationError(
      "campShiftId",
      `Смена с id "${input.campShift.id}" не найдена в этом предложении`,
    );
  }

  const shiftDateFrom = shift.dateFrom ? new Date(shift.dateFrom) : null;
  const shiftDateTo = shift.dateTo ? new Date(shift.dateTo) : null;

  const result = await createBookingWithInitialActivity({
    businessId,
    userId: input.userId ?? undefined,
    publicationType: PublicationType.OFFER,
    offerId: input.offerId,
    campShiftId: input.campShift.id,
    campShiftTitle: shift.title ?? input.campShift.title ?? null,
    campShiftDateFrom: shiftDateFrom ?? undefined,
    campShiftDateTo: shiftDateTo ?? undefined,
    customerName,
    customerPhone,
    customerEmail: normalizeOptionalString(input.customerEmail) ?? undefined,
    customerComment: normalizeOptionalString(input.comment) ?? undefined,
    childName: normalizeOptionalString(input.childName) ?? undefined,
    childAge: input.childAge ?? undefined,
    status: BookingStatus.NEW,
  });

  await triggerBookingCreatedSideEffects({
    bookingId: result.bookingId,
    userId: input.userId ?? null,
    entityType: "OFFER",
    entityId: input.offerId,
    entityTitle: offer.title ?? null,
    cityId: offer.place?.cityId ?? null,
    ownerUserId: offer.place?.ownerBusiness?.ownerUserId ?? null,
    businessId: offer.place?.ownerBusinessId ?? null,
    customerName,
    childName: normalizeOptionalString(input.childName),
    childAge: input.childAge ?? null,
    offerId: input.offerId,
    offerTitle: offer.title ?? null,
    campShiftId: input.campShift.id,
    campShiftTitle: shift.title ?? input.campShift.title ?? null,
    campShiftDateFrom: shiftDateFrom,
    campShiftDateTo: shiftDateTo,
  });

  await logBookingCreatedAudit({
    bookingId: result.bookingId,
    status: result.status,
    actorId: input.userId ?? null,
    actorRole: input.userId ? "USER" : "ANONYMOUS",
    publicationType: PublicationType.OFFER,
    entityType: "OFFER",
    entityId: input.offerId,
    businessId,
    customerName,
    customerPhone,
    customerEmail: normalizeOptionalString(input.customerEmail),
    metadata: {
      source: "camp_shift_booking",
      campShiftId: input.campShift.id,
    },
  });

  return result;
}

// ─── Error classes ────────────────────────────────────────────────────────────

export class BookingValidationError extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "BookingValidationError";
  }
}

/** New public requests in this section are paused by the server switch. */
export class NewRequestsPausedError extends BookingValidationError {
  constructor() {
    super("publicationId", NEW_REQUESTS_PAUSED_MESSAGE);
    this.name = "NewRequestsPausedError";
  }
}

export class BookingNotFoundError extends Error {
  constructor(message = "Не найдено") {
    super(message);
    this.name = "BookingNotFoundError";
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface RawCampSession {
  id?: string;
  title?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  capacity?: number | null;
  spotsLeft?: number | null;
  [key: string]: unknown;
}

function parseCampSessions(raw: unknown): Array<RawCampSession & { id: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === "object")
    .map((item, idx) => ({
      ...item,
      id: typeof item.id === "string" && item.id ? item.id : String(idx),
    }));
}
