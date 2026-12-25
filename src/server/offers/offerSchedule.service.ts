import { offerMayOmitPlace } from "@/lib/offers/offerPlaceRequirement";
import { Prisma } from "@prisma/client";
import { offerIsClass, timeToMinutes, type ClassScheduleInput } from "@/lib/offers/offerClassSchedule";
import { dateKeyInZone, isoWeekday, localMinuteKey, localMinuteToUtc } from "./slotTime";
import { mapToCreatePayload, mapToUpdatePayload, validateOpeningHours } from "@/lib/openingHours";
import type { OpeningHoursData } from "@/components/openingHours/openingHours.types";
import {
  bookingColumnsForMethod,
  normalizeClosedDates,
  validateExternalUrl,
  type OfferScheduleInput,
} from "@/lib/offers/offerSchedule";

export class OfferScheduleValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OfferScheduleValidationError";
  }
}

/** Ссылка внешней записи у опубликованного оффера — внешний URL, то есть контент (решение 2 фазы 0). */
export class OfferExternalUrlRequiresModerationError extends Error {
  constructor() {
    super("Внешняя ссылка опубликованного предложения проходит модерацию");
    this.name = "OfferExternalUrlRequiresModerationError";
  }
}

/**
 * Колонки `Offer`, которые расписание меняет напрямую. Идут в общий `updateData` роута, чтобы
 * проходить проверку опубликованных офферов по полям и попадать в журнал операционных правок.
 */
export function scheduleOfferColumns(input: OfferScheduleInput | undefined): {
  bookingEnabled?: boolean;
  bookingMode?: "NONE" | "REQUEST_ONLY" | "EXTERNAL";
  inheritPlaceOpeningHours?: boolean;
} {
  if (!input) return {};
  const columns: ReturnType<typeof scheduleOfferColumns> = {};
  if (input.bookingMethod) Object.assign(columns, bookingColumnsForMethod(input.bookingMethod));
  if (input.hours) columns.inheritPlaceOpeningHours = input.hours.source === "place";
  return columns;
}

/** Проверка до записи: чтобы ошибка не оставила оффер наполовину сохранённым. */
export function assertScheduleValid(input: OfferScheduleInput | undefined): void {
  if (!input) return;
  if (input.bookingMethod === "EXTERNAL") {
    const error = validateExternalUrl(input.external?.url ?? "");
    if (error) throw new OfferScheduleValidationError(error);
  }
  if (input.hours?.source === "own") {
    const validation = validateOpeningHours(input.hours.data as OpeningHoursData);
    if (!validation.valid) {
      throw new OfferScheduleValidationError(validation.errors[0]?.message ?? "Некорректный режим работы");
    }
  }
}

type Db = Prisma.TransactionClient;

export interface ApplyOfferScheduleParams {
  db: Db;
  offerId: string;
  input: OfferScheduleInput | undefined;
  /** Опубликованный оффер, который правит не сотрудник: ссылку менять напрямую нельзя. */
  externalUrlNeedsModeration: boolean;
  /** Тип опубликованного оффера остаётся живым до одобрения ревизии. */
  typeChangeRequiresModeration?: boolean;
}

/**
 * Записывает режим работы, закрытые дни и ссылку внешней записи. Колонки `Offer`
 * (`bookingEnabled`, `bookingMode`, `inheritPlaceOpeningHours`) пишет роут — см. `scheduleOfferColumns`.
 * Вызывается внутри транзакции роута.
 */
export async function applyOfferSchedule(params: ApplyOfferScheduleParams): Promise<void> {
  const { db, offerId, input } = params;
  if (!input) {
    // A status-only submit of a draft must not skip the seat check.
    await assertOnlineBookingHasSeats(db, offerId, true);
    return;
  }
  if (params.typeChangeRequiresModeration && Object.keys(input).length > 0) {
    throw new OfferScheduleValidationError("Сначала отправьте смену типа предложения на модерацию без изменения расписания. Расписание нового типа можно настроить после одобрения.");
  }
  assertScheduleValid(input);

  if (input.bookingMethod === "USE_PUBLICATION_SLOTS") {
    const offer = await db.offer.findUniqueOrThrow({ where: { id: offerId }, select: { productType: true, classFormat: true, placeId: true } });
    if (!offerIsClass(offer.productType)) {
      throw new OfferScheduleValidationError("Онлайн-запись на время доступна только для занятий");
    }
    // Запись на время держится на бизнесе места, без места остаются заявка, ссылка или «без записи».
    if (!offer.placeId && offerMayOmitPlace(offer)) {
      throw new OfferScheduleValidationError("Для записи на время выберите место или способ «По заявке»");
    }
  }

  if (input.bookingMethod) {
    const existing = await db.offerBooking.findUnique({
      where: { offerId },
      select: { externalKind: true, externalUrl: true },
    });

    if (input.bookingMethod === "EXTERNAL" && input.external) {
      const nextUrl = input.external.url.trim();
      if (params.externalUrlNeedsModeration && nextUrl !== (existing?.externalUrl ?? "")) {
        throw new OfferExternalUrlRequiresModerationError();
      }
      await db.offerBooking.upsert({
        where: { offerId },
        create: { offerId, externalKind: input.external.kind, externalUrl: nextUrl },
        update: { externalKind: input.external.kind, externalUrl: nextUrl },
      });
    }
    // NONE / REQUEST_ONLY: ссылку не стираем — вернувшись к «Своей ссылке», партнёр найдёт прежнюю.
  }

  if (input.classSchedule) {
    await applyClassSchedule(db, offerId, input.classSchedule);
  }

  if (input.bookingMethod === "USE_PUBLICATION_SLOTS" || input.classSchedule) {
    await assertOnlineBookingHasSeats(db, offerId);
  }

  if (input.hours?.source === "own") {
    const data = input.hours.data as OpeningHoursData;
    const offer = await db.offer.findUniqueOrThrow({ where: { id: offerId }, select: { openingHoursId: true } });

    let openingHoursId = offer.openingHoursId;
    if (openingHoursId) {
      await db.openingHours.update({ where: { id: openingHoursId }, data: mapToUpdatePayload(data) });
    } else {
      const created = await db.openingHours.create({ data: mapToCreatePayload(data), select: { id: true } });
      openingHoursId = created.id;
      await db.offer.update({ where: { id: offerId }, data: { openingHoursId } });
    }

    // Заменяем только закрытые целиком дни; прочие исключения (особые часы) не трогаем.
    const closedDates = normalizeClosedDates(input.hours.closedDates);
    await db.openingHoursException.deleteMany({
      where: { openingHoursId, isClosed: true, allDay: true },
    });
    if (closedDates.length > 0) {
      const taken = await db.openingHoursException.findMany({
        where: { openingHoursId, date: { in: closedDates } },
        select: { date: true },
      });
      const takenDates = new Set(taken.map((row) => row.date));
      const toCreate = closedDates.filter((date) => !takenDates.has(date));
      if (toCreate.length > 0) {
        await db.openingHoursException.createMany({
          data: toCreate.map((date) => ({ openingHoursId, date, isClosed: true, allDay: true })),
        });
      }
    }
  }
}

/**
 * Онлайн-запись держит конкретные места, поэтому без вместимости не работает: слот с пустым
 * числом мест родителю не показывается. Колонки `Offer` к этому моменту уже записаны роутом.
 */
async function assertOnlineBookingHasSeats(db: Db, offerId: string, onlyWhenPending = false): Promise<void> {
  const offer = await db.offer.findUniqueOrThrow({
    where: { id: offerId },
    select: {
      status: true,
      productType: true,
      bookingMode: true,
      offerBooking: { select: { scheduleKind: true, capacity: true, rules: { select: { capacity: true } } } },
      sessions: { where: { isCancelled: false }, select: { capacity: true } },
    },
  });
  // A draft may stay unfinished. Submitting it writes the new status first, so the
  // check still runs on the way to moderation.
  if (offer.status === "DRAFT" || (onlyWhenPending && offer.status !== "PENDING")) return;
  if (offer.bookingMode !== "USE_PUBLICATION_SLOTS" || !offerIsClass(offer.productType)) return;
  const booking = offer.offerBooking;
  const seats = !booking ? [] : booking.scheduleKind === "RECURRING_SESSIONS" ? booking.rules : offer.sessions;
  if (seats.length === 0 || seats.some((item) => (item.capacity ?? booking?.capacity) == null)) {
    throw new OfferScheduleValidationError("Для онлайн-записи укажите расписание и количество мест");
  }
}

/** Срез расписания для журнала операционных правок (до/после). */
export async function snapshotOfferSchedule(db: Db, offerId: string): Promise<Prisma.InputJsonValue> {
  const offer = await db.offer.findUniqueOrThrow({
    where: { id: offerId },
    select: {
      bookingEnabled: true,
      bookingMode: true,
      inheritPlaceOpeningHours: true,
      offerBooking: {
        select: {
          externalKind: true,
          externalUrl: true,
          scheduleKind: true,
          durationMin: true,
          rules: { select: { weekday: true, startMinutes: true, endMinutes: true, capacity: true, validFrom: true, validTo: true } },
          exceptions: { select: { date: true } },
        },
      },
      sessions: { where: { isCancelled: false }, select: { startAt: true, capacity: true } },
      openingHours: {
        select: {
          mode: true,
          rules: { select: { dayOfWeek: true, allDay: true, intervals: { select: { startTime: true, endTime: true } } } },
          exceptions: { select: { date: true, isClosed: true, allDay: true } },
        },
      },
    },
  });
  return JSON.parse(JSON.stringify(offer)) as Prisma.InputJsonValue;
}

const dateOnly = (key: string) => new Date(`${key}T00:00:00.000Z`);

/**
 * Расписание занятий: правила/сессии заменяются целиком по данным формы. Занятия с действующими записями
 * убрать нельзя (см. assertBookingsKeepTheirTime); сессии с закрытыми заявками не удаляются, а отменяются
 * флагом, чтобы не оборвать `BookingRequest.offerSessionId`.
 * Способ записи не трогаем: слоты онлайн-записи в фазе 1 скрыты.
 */
async function applyClassSchedule(db: Db, offerId: string, schedule: ClassScheduleInput): Promise<void> {
  // Once active resource-linked extras exist, silently switching to a
  // capacity/session schedule would make INCLUDED extras block every booking.
  // Require the business to unlink or disable them before changing kinds.
  const resourceExtras = await db.offerBookingOption.count({
    where: { offerBooking: { offerId }, active: true,
      mode: { in: ["INCLUDED", "OPTIONAL"] }, bookingUnitId: { not: null } },
  });
  if (resourceExtras > 0) {
    throw new OfferScheduleValidationError(
      "Перед изменением расписания отключите допуслуги с отдельными ресурсами",
    );
  }
  const scheduleKind = schedule.kind === "recurring" ? "RECURRING_SESSIONS" : "DATED_SESSIONS";
  const booking = await db.offerBooking.upsert({
    where: { offerId },
    create: { offerId, scheduleKind, durationMin: schedule.durationMin },
    update: { scheduleKind, durationMin: schedule.durationMin },
    select: { id: true, timezone: true },
  });

  // Закрытые дни занятий — OfferScheduleException (решение 8 фазы 0).
  await db.offerScheduleException.deleteMany({ where: { offerBookingId: booking.id } });
  if (schedule.closedDates.length > 0) {
    await db.offerScheduleException.createMany({
      data: [...new Set(schedule.closedDates)].map((date) => ({ offerBookingId: booking.id, date: dateOnly(date) })),
    });
  }

  if (schedule.kind === "recurring") {
    const groupIds = new Set<string>();
    const tariffIds = new Set<string>();
    for (const group of schedule.groups) {
      if (groupIds.has(group.id)) throw new OfferScheduleValidationError("Повторяющийся ID группы");
      groupIds.add(group.id);
      for (const tariff of group.tariffs) {
        if (tariffIds.has(tariff.id)) throw new OfferScheduleValidationError("Повторяющийся ID тарифа");
        tariffIds.add(tariff.id);
      }
    }
    // Preserve stable wizard IDs; never remove groups referenced by historical bookings.
    const existingGroups = await db.offerClassGroup.findMany({
      where: { offerId }, select: { id: true },
    });
    const wantedIds = new Set(schedule.groups.map((group) => group.id));
    for (const [position, group] of schedule.groups.entries()) {
      const existingById = existingGroups.some((item) => item.id === group.id);
      if (!existingById) {
        const ownedElsewhere = await db.offerClassGroup.findUnique({ where: { id: group.id }, select: { offerId: true } });
        if (ownedElsewhere) throw new OfferScheduleValidationError("Идентификатор группы принадлежит другому предложению");
      }
      await db.offerClassGroup.upsert({
        where: { id: group.id },
        create: { id: group.id, offerId, title: group.title?.trim() || `Группа ${position + 1}`, position },
        update: { title: group.title?.trim() || `Группа ${position + 1}`, position, active: true },
      });
      const tariffs = group.tariffs ?? [];
      for (const [tariffPosition, tariff] of tariffs.entries()) {
        const old = await db.offerClassTariff.findUnique({ where: { id: tariff.id }, select: { groupId: true } });
        if (old && old.groupId !== group.id) throw new OfferScheduleValidationError("Тариф относится к другой группе");
        await db.offerClassTariff.upsert({
          where: { id: tariff.id },
          create: { id: tariff.id, groupId: group.id, kind: tariff.kind ?? null, title: tariff.title, price: tariff.price,
            unit: tariff.unit, periodDays: tariff.periodDays ?? null, visitsCount: tariff.visitsCount ?? null, position: tariffPosition },
          // An absent kind means the client does not know the field: keep the stored one.
          update: { ...(tariff.kind !== undefined ? { kind: tariff.kind } : {}), title: tariff.title, price: tariff.price, unit: tariff.unit,
            periodDays: tariff.periodDays ?? null, visitsCount: tariff.visitsCount ?? null, position: tariffPosition, active: true },
        });
      }
      await db.offerClassTariff.updateMany({
        where: { groupId: group.id, id: { notIn: tariffs.map((tariff) => tariff.id) } },
        data: { active: false },
      });
    }
    await db.offerClassGroup.updateMany({
      where: { offerId, id: { in: existingGroups.filter((group) => !wantedIds.has(group.id)).map((group) => group.id) } },
      data: { active: false },
    });
    await db.offerScheduleRule.deleteMany({ where: { offerBookingId: booking.id } });

    const rows = schedule.groups.flatMap((group) => {
      const period = group.period === undefined ? schedule.period : group.period;
      const validFrom = period?.from ? dateOnly(period.from) : null;
      const validTo = period?.to ? dateOnly(period.to) : null;
      const start = timeToMinutes(group.time);
      if (start === null) return [];
      return [...new Set(group.days)].map((weekday) => ({
        offerBookingId: booking.id,
        classGroupId: group.id,
        weekday,
        startMinutes: start,
        endMinutes: start + (group.durationMin ?? schedule.durationMin),
        validFrom,
        validTo,
        capacity: group.seats,
      }));
    });
    // Group-specific rules are separate even when their weekday/time overlap.
    const unique = rows;
    if (unique.length > 0) await db.offerScheduleRule.createMany({ data: unique });
    const closed = new Set(schedule.closedDates);
    await assertBookingsKeepTheirTime(db, offerId, booking.timezone, ({ startsAt, endsAt, classGroupId }) => {
      const date = dateKeyInZone(startsAt, booking.timezone);
      const local = localMinuteKey(startsAt, booking.timezone);
      const minute = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
      return !closed.has(date) && unique.some((rule) =>
        (!classGroupId || rule.classGroupId === classGroupId) &&
        rule.weekday === isoWeekday(date) && rule.startMinutes === minute &&
        (rule.endMinutes - rule.startMinutes) * 60_000 === endsAt.getTime() - startsAt.getTime() &&
        (!rule.validFrom || rule.validFrom.toISOString().slice(0, 10) <= date) &&
        (!rule.validTo || rule.validTo.toISOString().slice(0, 10) >= date));
    });
    await reconcileRecurringSessions(db, {
      offerId,
      timezone: booking.timezone,
      rules: unique,
      closedDates: new Set(schedule.closedDates),
    });
    return;
  }

  // Regular groups no longer available when switching to dated sessions; preserve IDs for history.
  await db.offerClassGroup.updateMany({ where: { offerId, active: true }, data: { active: false } });
  // Удаляем прежнее регулярное представление при переходе к разовым датам.
  await db.offerScheduleRule.deleteMany({ where: { offerBookingId: booking.id } });
  // Разовые занятия — OfferSession по датам.
  const wanted = new Map<number, { startAt: Date; endAt: Date; capacity: number | null }>();
  for (const item of schedule.dates) {
    const start = timeToMinutes(item.time);
    if (start === null) continue;
    const startAt = localMinuteToUtc(item.date, start, booking.timezone);
    const endAt = localMinuteToUtc(item.date, start + schedule.durationMin, booking.timezone);
    if (!startAt || !endAt) throw new OfferScheduleValidationError("Некорректное время занятия");
    wanted.set(startAt.getTime(), { startAt, endAt, capacity: item.seats });
  }
  await assertBookingsKeepTheirTime(db, offerId, booking.timezone, ({ startsAt, endsAt }) =>
    wanted.get(startsAt.getTime())?.endAt.getTime() === endsAt.getTime());
  for (const row of wanted.values()) {
    await db.offerSession.upsert({
      where: { offerId_startAt: { offerId, startAt: row.startAt } },
      create: { offerId, ...row },
      update: { endAt: row.endAt, capacity: row.capacity, isCancelled: false },
    });
  }
  const existing = await db.offerSession.findMany({
    where: { offerId },
    select: { id: true, startAt: true, _count: { select: { bookingRequests: true } } },
  });
  const stale = existing.filter((row) => !wanted.has(row.startAt.getTime()));
  const removable = stale.filter((row) => row._count.bookingRequests === 0).map((row) => row.id);
  // Действующих будущих записей здесь уже нет: остались прошедшие занятия и закрытые заявки.
  const booked = stale.filter((row) => row._count.bookingRequests > 0).map((row) => row.id);
  if (removable.length > 0) await db.offerSession.deleteMany({ where: { id: { in: removable } } });
  if (booked.length > 0) {
    await db.offerSession.updateMany({ where: { id: { in: booked } }, data: { isCancelled: true } });
  }
}

/**
 * Новое расписание не отменяет молча занятые места. Если у будущей записи (подтверждённой или ждущей
 * ответа) пропадает группа, день, время или меняется длительность, сохранение отклоняется целиком:
 * бизнес сначала сам решает эти записи, и родитель получает обычное уведомление.
 */
async function assertBookingsKeepTheirTime(
  db: Db,
  offerId: string,
  timezone: string,
  fits: (booking: { startsAt: Date; endsAt: Date; classGroupId: string | null }) => boolean,
): Promise<void> {
  // Ждём параллельную запись на эти сессии, чтобы увидеть и её.
  await db.$queryRaw`SELECT "id" FROM "OfferSession" WHERE "offerId" = ${offerId} FOR UPDATE`;
  const now = new Date();
  const future = { gt: now };
  const requests = await db.bookingRequest.findMany({
    where: {
      offerId,
      AND: [
        { OR: [{ startsAt: future }, { startsAt: null, offerSession: { startAt: future } }] },
        { OR: [{ status: "CONFIRMED" }, { status: "NEW", OR: [{ holdUntil: null }, { holdUntil: future }] }] },
      ],
    },
    select: { startsAt: true, endsAt: true, classGroupId: true, offerSession: { select: { startAt: true, endAt: true } } },
  });
  const lost = new Map<number, number>();
  for (const request of requests) {
    const startsAt = request.startsAt ?? request.offerSession?.startAt;
    const endsAt = request.endsAt ?? request.offerSession?.endAt;
    if (!startsAt || !endsAt || fits({ startsAt, endsAt, classGroupId: request.classGroupId })) continue;
    lost.set(startsAt.getTime(), (lost.get(startsAt.getTime()) ?? 0) + 1);
  }
  if (lost.size === 0) return;
  const times = [...lost].sort(([a], [b]) => a - b);
  const label = new Intl.DateTimeFormat("ru-RU", { timeZone: timezone, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const shown = times.slice(0, 5).map(([time, count]) => `${label.format(time)} (записей: ${count})`).join("; ");
  const more = times.length > 5 ? ` и ещё занятий: ${times.length - 5}` : "";
  throw new OfferScheduleValidationError(
    `Расписание не сохранено: на занятия уже записались. ${shown}${more}. ` +
    "Верните эти занятия в расписание или сначала отмените записи в разделе «Записи и заказы».",
  );
}

/**
 * Сессии регулярного расписания материализуются при первой записи. Пустые можно удалить: слот
 * снова посчитается из правил. Сессии с заявками сохраняются и остаются активными, пока их время
 * есть в расписании; отменённая сессия навсегда закрывает слот и не даёт подтвердить заявку.
 */
async function reconcileRecurringSessions(db: Db, params: {
  offerId: string;
  timezone: string;
  rules: Array<{ weekday: number; startMinutes: number; endMinutes: number; validFrom: Date | null; validTo: Date | null; capacity: number | null }>;
  closedDates: Set<string>;
}): Promise<void> {
  const { offerId } = params;
  // Ждём параллельную запись на эти сессии, чтобы не удалить только что занятую.
  await db.$queryRaw`SELECT "id" FROM "OfferSession" WHERE "offerId" = ${offerId} FOR UPDATE`;
  await db.offerSession.deleteMany({
    where: { offerId, bookingRequests: { none: {} }, allocations: { none: {} } },
  });
  // Only rows that actually change are written, in one statement per distinct quota and duration,
  // so a long booking history does not turn every save into a row-by-row rewrite.
  const kept = await db.offerSession.findMany({
    where: { offerId },
    select: { id: true, startAt: true, endAt: true, capacity: true, isCancelled: true },
  });
  const cancelled: string[] = [];
  const changed = new Map<string, { capacity: number | null; durationMin: number; ids: string[] }>();
  for (const session of kept) {
    const date = dateKeyInZone(session.startAt, params.timezone);
    const local = localMinuteKey(session.startAt, params.timezone);
    const minute = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
    const rule = params.closedDates.has(date) ? undefined : params.rules.find((rule) =>
      rule.weekday === isoWeekday(date) && rule.startMinutes === minute &&
      (!rule.validFrom || rule.validFrom.toISOString().slice(0, 10) <= date) &&
      (!rule.validTo || rule.validTo.toISOString().slice(0, 10) >= date));
    if (!rule) {
      if (!session.isCancelled) cancelled.push(session.id);
      continue;
    }
    // Group quotas come from the rules; the shared value serves schedules without groups.
    const durationMin = rule.endMinutes - rule.startMinutes;
    const endAt = session.startAt.getTime() + durationMin * 60_000;
    if (session.isCancelled || session.endAt.getTime() !== endAt || session.capacity !== rule.capacity) {
      const key = `${rule.capacity}|${durationMin}`;
      const entry = changed.get(key) ?? { capacity: rule.capacity, durationMin, ids: [] };
      entry.ids.push(session.id);
      changed.set(key, entry);
    }
  }
  if (cancelled.length > 0) {
    await db.offerSession.updateMany({ where: { id: { in: cancelled } }, data: { isCancelled: true } });
  }
  for (const { capacity, durationMin, ids } of changed.values()) {
    await db.$executeRaw`UPDATE "OfferSession"
      SET "isCancelled" = false, "capacity" = ${capacity}::int,
          "endAt" = "startAt" + make_interval(mins => ${durationMin}::int)
      WHERE "id" IN (${Prisma.join(ids)})`;
  }
}
