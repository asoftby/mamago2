import prisma from "@/lib/prisma";
import { standardResponseDeadline } from "@/lib/booking/standardResponseDeadline";
import { parsePriceData } from "@/lib/priceItems";
import { normalizePhoneToE164 } from "@/lib/phone/e164";
import { calculateBookingPrice, BookingPriceError } from "./bookingPrice";
import { BookingStatus, Prisma, PublicationType, ScheduleKind } from "@prisma/client";
import { loadSlotSnapshot } from "./getSlots";
import { calculateSlots, type SlotSnapshot } from "./slotAvailability";
import { dateKeyInZone, isoWeekday, localMinuteKey } from "./slotTime";
import { slotIntentHash, slotKeyLock, validSlotKey } from "./slotIdempotency";
import { expireBookingUnitHolds, isAllocationOverlapError, lockBookingUnits } from "@/server/services/booking/resourceAllocation";
import { assertBookingDuration } from "./bookingDuration";

const MINUTE_MS = 60_000;
const PHONE_RE = /^\+?[\d\s\-().]{7,20}$/;

/** The same number typed in another format is the same parent. */
const phoneIdentity = (raw: string) => normalizePhoneToE164(raw) || raw.replace(/\D/g, "");

export type ReserveSlotInput = {
  offerId: string;
  classGroupId?: string | null;
  classTariffId?: string | null;
  selectedOptionIds?: string[];
  /** A single UUID per customer intent; retries of the same intent return the first result. */
  idempotencyKey?: string;
  childId?: string | null;
  startsAt: Date;
  endsAt: Date;
  seats?: number;
  unitId?: string;
  /** Explicit all-or-nothing set of exclusive resources; cannot combine with unitId. */
  unitIds?: string[];
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  customerComment?: string | null;
  userId?: string | null;
  planItemId?: string | null;
  holdMinutes?: number;
  childName?: string | null;
  childAge?: number | null;
};

export class SlotReservationError extends Error {
  constructor(
    public readonly code: "INVALID_SLOT" | "SLOT_UNAVAILABLE" | "OFFER_UNAVAILABLE" | "UNIT_REQUIRED" | "DUPLICATE_REQUEST",
    message: string,
  ) {
    super(message);
    this.name = "SlotReservationError";
  }
}

function availableSlot(snapshot: SlotSnapshot, input: ReserveSlotInput, now: Date) {
  const slots = calculateSlots(snapshot, {
    from: input.startsAt,
    to: new Date(input.startsAt.getTime() + 1),
    requestedSeats: input.seats ?? 1,
    ...(snapshot.scheduleKind === ScheduleKind.ON_REQUEST_WINDOWS ? {
      requestedDurationMinutes: (input.endsAt.getTime() - input.startsAt.getTime()) / MINUTE_MS,
    } : {}),
  }, now);
  return slots.find((slot) =>
    slot.startsAt.getTime() === input.startsAt.getTime() &&
    slot.endsAt.getTime() === input.endsAt.getTime());
}

function sessionCapacity(snapshot: SlotSnapshot, start: Date): number | null {
  const existing = snapshot.sessions.find((session) => session.startAt.getTime() === start.getTime());
  if (existing?.capacity != null) return existing.capacity;
  const local = localMinuteKey(start, snapshot.timezone);
  const date = dateKeyInZone(start, snapshot.timezone);
  const minute = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
  const rule = snapshot.rules.find((item) =>
    item.weekday === isoWeekday(date) && item.startMinutes === minute &&
    (!item.validFrom || item.validFrom <= date) && (!item.validTo || item.validTo >= date));
  return rule?.capacity ?? snapshot.capacity;
}

/**
 * Reserve a slot using the existing BookingRequest and BookingAllocation tables.
 * The preview is recalculated under the transaction; only this path commits a hold.
 */
type ManualReservation = {
  tx: Prisma.TransactionClient;
  businessId: string;
  actorId: string;
  requestKey: string;
  hash: string;
  status: "NEW" | "CONFIRMED";
  adultsCount: number;
  childrenCount: number;
};

export async function reserveSlot(input: ReserveSlotInput, manual?: ManualReservation): Promise<{ bookingId: string; requestNumber: number; holdUntil: Date; replayed: boolean; status: BookingStatus }> {
  const seats = input.seats ?? 1;
  const holdMinutes = input.holdMinutes ?? 24 * 60;
  const requestedUnits = input.unitIds;
  if (requestedUnits !== undefined &&
      (!Array.isArray(requestedUnits) || requestedUnits.length === 0 || requestedUnits.length > 8 ||
        requestedUnits.some((id) => typeof id !== "string" || !id.trim() || id.length > 128) ||
        new Set(requestedUnits).size !== requestedUnits.length || input.unitId !== undefined)) {
    throw new SlotReservationError("INVALID_SLOT", "Некорректный выбор ресурсов");
  }
  if (!Number.isInteger(seats) || seats < 1 || seats > 100 ||
      !Number.isInteger(holdMinutes) || holdMinutes < 1 || holdMinutes > 24 * 60 ||
      !(input.startsAt instanceof Date) || !(input.endsAt instanceof Date) ||
      !Number.isFinite(input.startsAt.getTime()) || !Number.isFinite(input.endsAt.getTime()) ||
      input.endsAt <= input.startsAt || !input.customerName?.trim() ||
      !PHONE_RE.test(input.customerPhone?.trim() ?? "")) {
    throw new SlotReservationError("INVALID_SLOT", "Некорректные данные для бронирования");
  }
  if (input.idempotencyKey !== undefined && !validSlotKey(input.idempotencyKey)) {
    throw new SlotReservationError("INVALID_SLOT", "Некорректный ключ повторной отправки");
  }
  const intentHash = input.idempotencyKey ? slotIntentHash(input) : null;
  const now = new Date();
  try {
    async function reserve(tx: Prisma.TransactionClient) {
      const offer = await tx.offer.findUnique({
        where: { id: input.offerId },
        select: { status: true, productType: true, bookingEnabled: true, bookingMode: true, currency: true, priceItems: true, classGroups: { include: { tariffs: true, rules: true } }, place: { select: { ownerBusinessId: true } }, offerBooking: { select: { leadTimeHours: true, timezone: true, scheduleKind: true,
          durationMin: true, maxExtensionHours: true, extensionHourPriceByn: true,
          extensionDiscountPercent: true, basePriceByn: true, options: true } } },
      });
      const businessId = offer?.place?.ownerBusinessId;
      if (!offer || offer.status !== "PUBLISHED" || !businessId || !offer.offerBooking) {
        throw new SlotReservationError("OFFER_UNAVAILABLE", "Предложение сейчас недоступно для записи");
      }
      if (manual && (businessId !== manual.businessId || !offer.bookingEnabled ||
          (offer.bookingMode !== "USE_PUBLICATION_DATES" && offer.bookingMode !== "USE_PUBLICATION_SLOTS"))) {
        throw new SlotReservationError("OFFER_UNAVAILABLE", "Предложение недоступно для записи");
      }
      if (input.idempotencyKey) {
        // Serialize identical retry keys BEFORE availability/holds are inspected.
        // A unique DB index is the final guard against duplicate commits.
        const advisoryKey = slotKeyLock(input.offerId, input.idempotencyKey);
        await tx.$queryRaw<Array<{ locked: number }>>`
          SELECT 1 AS "locked" FROM pg_advisory_xact_lock(${advisoryKey}::bigint)
        `;
        const previous = await tx.bookingRequest.findFirst({
          where: { offerId: input.offerId, slotIdempotencyKey: input.idempotencyKey },
          select: { id: true, requestNumber: true, slotRequestHash: true, holdUntil: true, status: true },
        });
        if (previous) {
          if (previous.slotRequestHash !== intentHash || !previous.holdUntil) {
            throw new SlotReservationError("INVALID_SLOT", "Ключ уже использован для другой заявки");
          }
          // Even when a hold expired, replay must not create a fresh booking.
          return { bookingId: previous.id, requestNumber: previous.requestNumber, holdUntil: previous.holdUntil, replayed: true, status: previous.status };
        }
      }
      const groups = offer.classGroups.filter((group) => group.active);
      const group = input.classGroupId ? groups.find((item) => item.id === input.classGroupId) : null;
      if ((groups.length > 0 && !group) || (input.classGroupId && !group)) throw new SlotReservationError("INVALID_SLOT", "Выберите доступную группу");
      const structuredTariffs = group?.tariffs.filter((item) => item.active) ?? [];
      const legacyTariffs = parsePriceData(offer.priceItems).items;
      const tariff = structuredTariffs.length > 0
        ? structuredTariffs.find((item) => item.id === input.classTariffId)
        : !group ? legacyTariffs.find((item) => item.id === input.classTariffId) : null;
      if ((structuredTariffs.length > 0 || (!group && legacyTariffs.length > 0)) && !tariff) {
        throw new SlotReservationError("INVALID_SLOT", "Выберите доступный тариф");
      }
      if (input.classTariffId && !tariff) throw new SlotReservationError("INVALID_SLOT", "Тариф недоступен для выбранной группы");
      const durationMinutes = (input.endsAt.getTime() - input.startsAt.getTime()) / MINUTE_MS;
      if (offer.offerBooking.scheduleKind === ScheduleKind.ON_REQUEST_WINDOWS) try {
        assertBookingDuration({
          scheduleKind: offer.offerBooking.scheduleKind,
          durationMin: offer.offerBooking.durationMin,
          maxExtensionHours: offer.offerBooking.maxExtensionHours,
          extensionHourPriceByn: offer.offerBooking.extensionHourPriceByn?.toString() ?? null,
          extensionDiscountPercent: offer.offerBooking.extensionDiscountPercent,
          hasClassGroups: groups.length > 0,
        }, durationMinutes);
      } catch {
        throw new SlotReservationError("INVALID_SLOT", "Выбранная продолжительность недоступна");
      }
      let pricing: ReturnType<typeof calculateBookingPrice>;
      try {
        pricing = calculateBookingPrice({
          currency: offer.currency, seats,
          durationMinutes,
          baseDurationMinutes: offer.offerBooking.scheduleKind === "ON_REQUEST_WINDOWS"
            ? (offer.offerBooking.durationMin ?? durationMinutes) : durationMinutes,
          extensionHourPriceByn: offer.offerBooking.extensionHourPriceByn?.toString() ?? null,
          extensionDiscountPercent: offer.offerBooking.extensionDiscountPercent,
          basePriceByn: offer.offerBooking.basePriceByn?.toString() ?? null,
          tariff: tariff ? {
            id: tariff.id, title: "title" in tariff ? tariff.title : tariff.label,
            price: tariff.price, unit: tariff.unit,
          } : null,
          options: offer.offerBooking.options.map(item => ({
            id: item.id, title: item.title, mode: item.mode,
            priceByn: item.priceByn.toString(), bookingUnitId: item.bookingUnitId,
            active: item.active,
          })),
          selectedOptionIds: input.selectedOptionIds,
        });
      } catch (error) {
        if (error instanceof BookingPriceError) {
          throw new SlotReservationError("INVALID_SLOT", error.message);
        }
        throw error;
      }
      if (group && group.rules.length === 0) throw new SlotReservationError("INVALID_SLOT", "Расписание группы не задано");
      if (group) {
        const date = dateKeyInZone(input.startsAt, offer.offerBooking.timezone);
        const local = localMinuteKey(input.startsAt, offer.offerBooking.timezone);
        const minutes = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
        const belongsToGroup = group.rules.some((rule) =>
          rule.weekday === isoWeekday(date) && rule.startMinutes === minutes &&
          (!rule.validFrom || date >= rule.validFrom.toISOString().slice(0, 10)) &&
          (!rule.validTo || date <= rule.validTo.toISOString().slice(0, 10)));
        if (!belongsToGroup) throw new SlotReservationError("INVALID_SLOT", "Время не соответствует расписанию группы");
      }
      // Serialize reservations within the same class group; different groups keep separate quotas.
      if (group) {
        await tx.$queryRaw`SELECT "id" FROM "OfferClassGroup" WHERE "id" = ${group.id} AND "offerId" = ${input.offerId} FOR UPDATE`;
      }
      const query = { offerId: input.offerId, ...(group ? { classGroupId: group.id } : {}), from: input.startsAt, to: new Date(input.endsAt.getTime() + 1), requestedSeats: seats, ...(offer.offerBooking.scheduleKind === ScheduleKind.ON_REQUEST_WINDOWS ? { requestedDurationMinutes: durationMinutes } : {}) };
      const initial = await loadSlotSnapshot(query, tx);
      if (!initial) throw new SlotReservationError("OFFER_UNAVAILABLE", "Запись по расписанию не включена");
      const candidate = availableSlot(initial, input, now);
      if (!candidate) throw new SlotReservationError("SLOT_UNAVAILABLE", "Слот уже недоступен");

      const holdUntil = new Date(Math.min(
        now.getTime() + holdMinutes * MINUTE_MS,
        input.startsAt.getTime() - offer.offerBooking.leadTimeHours * 60 * MINUTE_MS,
      ));
      if (holdUntil <= now) throw new SlotReservationError("SLOT_UNAVAILABLE", "Время записи на этот слот истекло");

      let sessionId: string | null = null;
      let selectedUnitIds: string[] = [];
      if (initial.scheduleKind === ScheduleKind.ON_REQUEST_WINDOWS) {
        const baseUnits = requestedUnits ??
          (input.unitId ? [input.unitId] :
            candidate.unitIds.length === 1 ? [candidate.unitIds[0]] : []);
        // Option resources supplement, never replace, the required main unit.
        // Until the public main-unit picker exists, ambiguous base selection
        // must fail closed rather than reserving only an optional accessory.
        if (baseUnits.length === 0) {
          throw new SlotReservationError("UNIT_REQUIRED", "Выберите основной ресурс для бронирования");
        }
        selectedUnitIds = [...new Set([...baseUnits, ...pricing.optionUnitIds])];
        if (selectedUnitIds.length === 0) {
          throw new SlotReservationError("UNIT_REQUIRED", "Выберите конкретный ресурс для бронирования");
        }
        if (selectedUnitIds.some((id) => !candidate.unitIds.includes(id))) {
          throw new SlotReservationError("SLOT_UNAVAILABLE", "Один из ресурсов уже занят");
        }
        if (!await lockBookingUnits(tx, businessId, selectedUnitIds)) {
          throw new SlotReservationError("SLOT_UNAVAILABLE", "Ресурс больше не доступен");
        }
        await expireBookingUnitHolds(tx, selectedUnitIds);
      } else {
        if (input.unitId !== undefined || requestedUnits !== undefined || pricing.optionUnitIds.length > 0) {
          throw new SlotReservationError("INVALID_SLOT", "Для групповой записи ресурсы выбирать не нужно");
        }
        const capacity = sessionCapacity(initial, input.startsAt);
        if (capacity == null || capacity < seats) throw new SlotReservationError("SLOT_UNAVAILABLE", "Нет свободных мест");
        const session = await tx.offerSession.upsert({
          where: { offerId_startAt: { offerId: input.offerId, startAt: input.startsAt } },
          create: { offerId: input.offerId, startAt: input.startsAt, endAt: input.endsAt, capacity },
          update: {},
          select: { id: true },
        });
        // A row lock serializes concurrent group reservations, including first
        // materialization through the unique (offerId, startAt) upsert above.
        await tx.$queryRaw`SELECT "id" FROM "OfferSession" WHERE "id" = ${session.id} FOR UPDATE`;
        sessionId = session.id;
        // Checked under the session lock, so two parallel submissions cannot both pass.
        // The same family may still add another child by name.
        if (!manual) {
          // At most the session's active requests, so comparing phones here is bounded.
          const active = await tx.bookingRequest.findMany({
            where: {
              offerSessionId: session.id,
              classGroupId: group?.id ?? null,
              childName: input.childName?.trim() || null,
              OR: [
                { status: BookingStatus.CONFIRMED },
                { status: BookingStatus.NEW, OR: [{ holdUntil: null }, { holdUntil: { gt: now } }] },
              ],
            },
            select: { customerPhone: true, userId: true },
          });
          const phone = phoneIdentity(input.customerPhone);
          if (active.some((request) =>
            (input.userId && request.userId === input.userId) ||
            phoneIdentity(request.customerPhone ?? "") === phone)) {
            throw new SlotReservationError("DUPLICATE_REQUEST", "Заявка на эту запись уже существует");
          }
        }
      }

      // The row-lock wait may outlast the original preview or hold deadline.
      const checkedAt = new Date();
      if (holdUntil <= checkedAt) {
        throw new SlotReservationError("SLOT_UNAVAILABLE", "Время удержания слота истекло");
      }
      const current = await loadSlotSnapshot(query, tx);
      const checked = current && availableSlot(current, input, checkedAt);
      if (!current || !checked || selectedUnitIds.some((id) => !checked.unitIds.includes(id))) {
        throw new SlotReservationError("SLOT_UNAVAILABLE", "Слот только что заняли");
      }
      const status = manual?.status ?? BookingStatus.NEW;
      const confirmed = status === BookingStatus.CONFIRMED;
      // D-06: the business sees the same deadline as the parent's hold.
      const deadline = standardResponseDeadline(now, input.startsAt);
      const responseDueAt = deadline && deadline > now && deadline < holdUntil ? deadline : holdUntil;
      const booking = await tx.bookingRequest.create({
        data: {
          businessId,
          userId: input.userId ?? null,
          planItemId: input.planItemId ?? null,
          publicationType: PublicationType.OFFER,
          offerId: input.offerId,
          classGroupId: group?.id ?? null,
          classGroupTitle: group?.title ?? null,
          classTariffId: tariff?.id ?? null,
          classTariffTitle: tariff ? ('title' in tariff ? tariff.title : tariff.label) : null,
          classTariffPrice: tariff?.price ?? null,
          classTariffUnit: tariff?.unit ?? null,
          bookingPriceSnapshot: pricing.snapshot as unknown as Prisma.InputJsonValue,
          bookingTotalByn: pricing.snapshot.totalByn,
          slotIdempotencyKey: input.idempotencyKey ?? null,
          slotRequestHash: intentHash,
          offerSessionId: sessionId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          seats,
          holdUntil: confirmed ? null : holdUntil,
          // Client slot requests auto-expire if the business stays silent.
          ...(!manual ? { responseDueAt } : {}),
          status,
          // Seats of a class are children; without this the cabinet shows one adult.
          ...(!manual && (offer.productType === "ONE_TIME_ACTIVITY" || offer.productType === "REGULAR_ACTIVITY")
            ? { adultsCount: 0, childrenCount: seats } : {}),
          ...(manual ? {
            source: "MANUAL", manualRequestKey: manual.requestKey, manualRequestHash: manual.hash,
            adultsCount: manual.adultsCount, childrenCount: manual.childrenCount,
            requestedDate: new Date(dateKeyInZone(input.startsAt, offer.offerBooking.timezone)),
            requestedTime: localMinuteKey(input.startsAt, offer.offerBooking.timezone).slice(11, 16),
          } : {}),
          customerName: input.customerName.trim(),
          childName: input.childName?.trim() || null,
          childAge: input.childAge ?? null,
          customerPhone: input.customerPhone.trim(),
          customerEmail: input.customerEmail?.trim() || null,
          customerComment: input.customerComment?.trim() || null,
          lastActivityAt: now,
        },
        select: { id: true, requestNumber: true },
      });
      await tx.bookingActivity.create({
        data: { bookingId: booking.id, type: "CREATED", actorType: manual ? "BUSINESS" : "SYSTEM", actorId: manual?.actorId, payload: Prisma.JsonNull, createdAt: now },
      });
      // The request and EVERY required resource hold commit atomically.
      // A conflict on any later allocation rolls back all previous holds.
      if (selectedUnitIds.length) {
        const required = new Set(selectedUnitIds);
        await tx.bookingAllocation.createMany({
          data: current.units.filter((unit) => required.has(unit.id)).map((unit) => ({
            bookingUnitId: unit.id,
            bookingRequestId: booking.id,
            blockStart: new Date(input.startsAt.getTime() - unit.prepMinutes * MINUTE_MS),
            blockEnd: new Date(input.endsAt.getTime() + (unit.cleanupMinutes + current.bufferMin) * MINUTE_MS),
            status: confirmed ? "CONFIRMED" : "HELD",
            expiresAt: confirmed ? null : holdUntil,
          })),
        });
      }
      return { bookingId: booking.id, requestNumber: booking.requestNumber, holdUntil, replayed: false, status };
    }
    return manual ? await reserve(manual.tx) : await prisma.$transaction(reserve, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 });
  } catch (error) {
    if (isAllocationOverlapError(error)) {
      throw new SlotReservationError("SLOT_UNAVAILABLE", "Слот только что заняли");
    }
    throw error;
  }
}
