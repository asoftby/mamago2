import { publicOfferSessionWhere } from "@/lib/offers/publicOfferSessions";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  OfferExternalUrlRequiresModerationError,
  OfferScheduleValidationError,
  applyOfferSchedule,
  scheduleOfferColumns,
} from "./offerSchedule.service";
import { buildClassScheduleInput, defaultClassSchedule, groupsFromRules } from "@/lib/offers/offerClassSchedule";
import { hoursFromSimple } from "@/lib/offers/offerSchedule";
import { BookingValidationError, createPublicBooking } from "@/server/services/booking/booking.service";
import { getSlots } from "@/server/offers/getSlots";
import { reserveSlot, SlotReservationError } from "@/server/offers/reserveSlot";
import { buildClassesMembershipWhere } from "@/server/discovery/classesMembership";
import {
  archiveBusinessTeacher,
  createBusinessTeacher,
  listBusinessTeachers,
  updateBusinessTeacher,
} from "@/server/business/businessTeachers.service";
import { classContentInputSchema, classContentOfferColumns, readClassTeachers } from "@/lib/offers/offerClassContent";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("offerSchedule integration tests require a disposable localhost PostgreSQL DATABASE_URL");
}
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const ownerId = `sched-owner-${run}`;
let businessId = "";
let placeId = "";
const offerIds: string[] = [];

after(async () => {
  if (offerIds.length) {
    await db.bookingRequest.deleteMany({ where: { offerId: { in: offerIds } } });
    await db.offer.deleteMany({ where: { id: { in: offerIds } } });
  }
  if (placeId) await db.place.delete({ where: { id: placeId } });
  if (businessId) await db.business.delete({ where: { id: businessId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

async function newOffer(extra: Record<string, unknown> = {}) {
  if (!businessId) {
    await db.user.create({ data: { id: ownerId, email: `${ownerId}@example.test` } });
    businessId = (await db.business.create({ data: { name: `sched-${run}`, ownerUserId: ownerId } })).id;
    placeId = (
      await db.place.create({
        data: {
          title: `Sched place ${run}`,
          shortDesc: "Test place",
          createdByUserId: ownerId,
          ownerBusinessId: businessId,
          status: "PUBLISHED",
          activityTypes: [],
          ageTags: [],
          visitFormats: [],
        },
      })
    ).id;
  }
  const offer = await db.offer.create({
    data: { kind: "SERVICE", productType: "PLACE_VISIT", title: `Offer ${run}`, placeId, status: "DRAFT", ...extra },
  });
  offerIds.push(offer.id);
  return offer.id;
}

const ownHours = (closedDates: string[]) => ({
  source: "own" as const,
  data: hoursFromSimple({ days: ["MON", "TUE", "WED"], from: "10:00", to: "20:00" }),
  closedDates,
});

test("свой график: правила и закрытые дни записываются в OpeningHours оффера", async () => {
  const offerId = await newOffer();
  await db.$transaction((tx) =>
    applyOfferSchedule({
      db: tx,
      offerId,
      input: { hours: ownHours(["2026-11-07", "2026-10-18"]) },
      externalUrlNeedsModeration: false,
    }),
  );
  const offer = await db.offer.findUniqueOrThrow({
    where: { id: offerId },
    include: { openingHours: { include: { rules: { include: { intervals: true } }, exceptions: true } } },
  });
  assert.ok(offer.openingHoursId);
  assert.equal(offer.openingHours?.rules.length, 3);
  assert.deepEqual(
    offer.openingHours?.exceptions.map((item) => [item.date, item.isClosed, item.allDay]).sort(),
    [
      ["2026-10-18", true, true],
      ["2026-11-07", true, true],
    ],
  );
});

test("повторное сохранение заменяет закрытые дни, но не трогает особые часы", async () => {
  const offerId = await newOffer();
  await db.$transaction((tx) =>
    applyOfferSchedule({ db: tx, offerId, input: { hours: ownHours(["2026-10-18"]) }, externalUrlNeedsModeration: false }),
  );
  const { openingHoursId } = await db.offer.findUniqueOrThrow({ where: { id: offerId } });
  await db.openingHoursException.create({
    data: {
      openingHoursId: openingHoursId!,
      date: "2026-12-31",
      isClosed: false,
      allDay: false,
      intervals: { create: [{ startTime: "10:00", endTime: "14:00" }] },
    },
  });
  await db.$transaction((tx) =>
    applyOfferSchedule({ db: tx, offerId, input: { hours: ownHours(["2026-11-07"]) }, externalUrlNeedsModeration: false }),
  );
  const exceptions = await db.openingHoursException.findMany({ where: { openingHoursId: openingHoursId! } });
  assert.deepEqual(exceptions.map((item) => item.date).sort(), ["2026-11-07", "2026-12-31"]);
  // тот же OpeningHours, второй не создан
  assert.equal((await db.offer.findUniqueOrThrow({ where: { id: offerId } })).openingHoursId, openingHoursId);
});

test("«как у места» не удаляет и не создаёт свой график", async () => {
  const offerId = await newOffer();
  await db.$transaction((tx) =>
    applyOfferSchedule({ db: tx, offerId, input: { hours: { source: "place" } }, externalUrlNeedsModeration: false }),
  );
  assert.equal((await db.offer.findUniqueOrThrow({ where: { id: offerId } })).openingHoursId, null);
});

test("график без единого рабочего интервала у открытого дня отклоняется", async () => {
  const offerId = await newOffer();
  const data = hoursFromSimple({ days: ["MON"], from: "10:00", to: "20:00" });
  data.rules[0].intervals = [];
  await assert.rejects(
    db.$transaction((tx) =>
      applyOfferSchedule({
        db: tx,
        offerId,
        input: { hours: { source: "own", data, closedDates: [] } },
        externalUrlNeedsModeration: false,
      }),
    ),
    OfferScheduleValidationError,
  );
});

test("внешняя ссылка: опубликованный оффер партнёра не меняет её напрямую", async () => {
  const offerId = await newOffer();
  const set = (url: string, needsModeration: boolean) =>
    db.$transaction((tx) =>
      applyOfferSchedule({
        db: tx,
        offerId,
        input: { bookingMethod: "EXTERNAL", external: { kind: "TICKETS", url } },
        externalUrlNeedsModeration: needsModeration,
      }),
    );
  await set("https://tickets.example.by/a", false);
  await assert.rejects(set("https://tickets.example.by/b", true), OfferExternalUrlRequiresModerationError);
  // та же ссылка (повторное сохранение формы) не блокируется
  await set("https://tickets.example.by/a", true);
  const booking = await db.offerBooking.findUniqueOrThrow({ where: { offerId } });
  assert.equal(booking.externalUrl, "https://tickets.example.by/a");
  assert.equal(booking.externalKind, "TICKETS");
});

test("NONE и EXTERNAL не создают BookingRequest, REQUEST_ONLY создаёт", async () => {
  const input = {
    publicationType: "OFFER" as const,
    customerName: "Test Parent",
    customerPhone: "+375291112233",
    adultsCount: 1,
    childrenCount: 1,
  };
  for (const mode of ["NONE", "EXTERNAL"] as const) {
    const offerId = await newOffer({
      status: "PUBLISHED",
      bookingEnabled: false,
      bookingMode: mode,
      publishedAt: new Date(),
    });
    await assert.rejects(
      createPublicBooking({ ...input, publicationId: offerId }),
      (error: unknown) => error instanceof BookingValidationError,
    );
    assert.equal(await db.bookingRequest.count({ where: { offerId } }), 0);
  }
  const requestOffer = await newOffer({
    status: "PUBLISHED",
    bookingEnabled: true,
    bookingMode: "REQUEST_ONLY",
    publishedAt: new Date(),
  });
  await createPublicBooking({ ...input, publicationId: requestOffer });
  assert.equal(await db.bookingRequest.count({ where: { offerId: requestOffer } }), 1);
});

const classInput = (overrides: Record<string, unknown> = {}) => ({
  classSchedule: {
    kind: "recurring" as const,
    durationMin: 60,
    groups: [
      { id: `g-weekdays-${randomUUID()}`, tariffs: [], days: [2, 4], time: "17:30", seats: 8 },
      { id: `g-weekend-${randomUUID()}`, tariffs: [], days: [6], time: "11:00", seats: null },
    ],
    dates: [],
    period: { from: "2026-10-19", to: "2026-12-14" },
    closedDates: ["2026-11-07"],
    ...overrides,
  },
});

test("регулярные занятия: правила по дням, период курса и закрытые дни в OfferScheduleException", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  await db.$transaction((tx) =>
    applyOfferSchedule({ db: tx, offerId, input: classInput(), externalUrlNeedsModeration: false }),
  );
  const booking = await db.offerBooking.findUniqueOrThrow({
    where: { offerId },
    include: { rules: true, exceptions: true },
  });
  assert.equal(booking.scheduleKind, "RECURRING_SESSIONS");
  assert.equal(booking.durationMin, 60);
  assert.deepEqual(
    booking.rules.map((rule) => [rule.weekday, rule.startMinutes, rule.endMinutes, rule.capacity]).sort(),
    [
      [2, 1050, 1110, 8],
      [4, 1050, 1110, 8],
      [6, 660, 720, null],
    ],
  );
  assert.ok(booking.rules.every((rule) => rule.validFrom?.toISOString().startsWith("2026-10-19")));
  assert.ok(booking.rules.every((rule) => rule.validTo?.toISOString().startsWith("2026-12-14")));
  assert.deepEqual(booking.exceptions.map((item) => item.date.toISOString().slice(0, 10)), ["2026-11-07"]);
  // закрытые дни занятий не создают OpeningHours
  assert.equal((await db.offer.findUniqueOrThrow({ where: { id: offerId } })).openingHoursId, null);

  // повторное сохранение заменяет правила и закрытые дни, не плодя дубли
  await db.$transaction((tx) =>
    applyOfferSchedule({
      db: tx,
      offerId,
      input: classInput({ groups: [{ id: "g-monday", tariffs: [], days: [1], time: "09:00", seats: 5 }], period: null, closedDates: [] }),
      externalUrlNeedsModeration: false,
    }),
  );
  const after = await db.offerBooking.findUniqueOrThrow({ where: { offerId }, include: { rules: true, exceptions: true } });
  assert.deepEqual(after.rules.map((rule) => [rule.weekday, rule.startMinutes, rule.validFrom]), [[1, 540, null]]);
  assert.equal(after.exceptions.length, 0);
});

test("разовые занятия: OfferSession по датам в часовом поясе Минска, занятые сессии не удаляются", async () => {
  const offerId = await newOffer({ productType: "ONE_TIME_ACTIVITY" });
  const input = (dates: Array<{ date: string; time: string; seats: number | null }>) => ({
    classSchedule: { kind: "dated" as const, durationMin: 90, groups: [], dates, period: null, closedDates: [] },
  });
  await db.$transaction((tx) =>
    applyOfferSchedule({
      db: tx,
      offerId,
      input: input([
        { date: "2026-10-17", time: "12:00", seats: 10 },
        { date: "2026-10-24", time: "12:00", seats: null },
      ]),
      externalUrlNeedsModeration: false,
    }),
  );
  const sessions = await db.offerSession.findMany({ where: { offerId }, orderBy: { startAt: "asc" } });
  assert.equal((await db.offerBooking.findUniqueOrThrow({ where: { offerId } })).scheduleKind, "DATED_SESSIONS");
  // 12:00 по Минску (UTC+3) = 09:00 UTC, занятие 90 минут
  assert.deepEqual(sessions.map((row) => row.startAt.toISOString()), ["2026-10-17T09:00:00.000Z", "2026-10-24T09:00:00.000Z"]);
  assert.deepEqual(sessions.map((row) => row.endAt.toISOString()), ["2026-10-17T10:30:00.000Z", "2026-10-24T10:30:00.000Z"]);
  assert.deepEqual(sessions.map((row) => row.capacity), [10, null]);

  // на первую дату есть заявка: при удалении даты из расписания сессия отменяется, а не удаляется
  await db.bookingRequest.create({
    data: {
      businessId,
      publicationType: "OFFER",
      offerId,
      offerSessionId: sessions[0].id,
      customerName: "Parent",
      customerPhone: "+375291112233",
    },
  });
  await db.$transaction((tx) =>
    applyOfferSchedule({
      db: tx,
      offerId,
      input: input([{ date: "2026-10-31", time: "12:00", seats: 6 }]),
      externalUrlNeedsModeration: false,
    }),
  );
  const rows = await db.offerSession.findMany({ where: { offerId }, orderBy: { startAt: "asc" } });
  assert.deepEqual(
    rows.map((row) => [row.startAt.toISOString().slice(0, 10), row.isCancelled]),
    [
      ["2026-10-17", true],
      ["2026-10-31", false],
    ],
  );
});

test("расписание занятий не меняет способ записи", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY", bookingEnabled: true, bookingMode: "REQUEST_ONLY" });
  await db.$transaction((tx) =>
    applyOfferSchedule({ db: tx, offerId, input: classInput(), externalUrlNeedsModeration: false }),
  );
  const offer = await db.offer.findUniqueOrThrow({ where: { id: offerId } });
  assert.equal(offer.bookingEnabled, true);
  assert.equal(offer.bookingMode, "REQUEST_ONLY");
});

test("разные периоды одного слота переживают загрузку, изменение мест и повторное сохранение", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const booking = await db.offerBooking.create({ data: { offerId, scheduleKind: "RECURRING_SESSIONS", durationMin: 60 } });
  const originals = [
    { weekday: 1, startMinutes: 1020, endMinutes: 1080, capacity: 10, validFrom: new Date("2026-10-01Z"), validTo: new Date("2026-10-31Z") },
    { weekday: 1, startMinutes: 1020, endMinutes: 1080, capacity: 10, validFrom: new Date("2026-11-01Z"), validTo: new Date("2026-11-30Z") },
    { weekday: 3, startMinutes: 1080, endMinutes: 1140, capacity: null, validFrom: null, validTo: null },
    { weekday: 5, startMinutes: 1020, endMinutes: 1080, capacity: 8, validFrom: null, validTo: new Date("2026-12-31Z") },
  ];
  await db.offerScheduleRule.createMany({ data: originals.map(rule => ({ ...rule, offerBookingId: booking.id })) });
  const signature = (rules: Array<{ weekday: number; startMinutes: number; endMinutes: number; validFrom: Date | null; validTo: Date | null }>) => rules.map(rule => JSON.stringify({
    weekday: rule.weekday, startMinutes: rule.startMinutes, endMinutes: rule.endMinutes,
    validFrom: rule.validFrom?.toISOString().slice(0, 10) ?? null,
    validTo: rule.validTo?.toISOString().slice(0, 10) ?? null,
  })).sort();
  for (let pass = 0; pass < 2; pass++) {
    const stored = await db.offerScheduleRule.findMany({ where: { offerBookingId: booking.id } });
    const form = { ...defaultClassSchedule(), ...groupsFromRules(stored) };
    form.groups.find(group => group.period?.from === "2026-11-01")!.seats = "12";
    const classSchedule = buildClassScheduleInput(form, [], "REGULAR_ACTIVITY", "60")!;
    await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, input: { classSchedule }, externalUrlNeedsModeration: false }));
    const saved = await db.offerScheduleRule.findMany({ where: { offerBookingId: booking.id } });
    assert.deepEqual(signature(saved), signature(originals));
    assert.equal(saved.find(rule => rule.validFrom?.toISOString().startsWith("2026-11-01"))?.capacity, 12);
  }
});

test("повторный ID группы отклоняется без потери существующего расписания", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const first = { kind: "recurring" as const, durationMin: 60, dates: [], closedDates: ["2026-12-01"], period: null,
    groups: [{ id: "g-dup", tariffs: [], days: [1], time: "17:00", seats: 10, period: { from: "2026-10-01", to: "2026-10-31" } }] };
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, input: { classSchedule: first }, externalUrlNeedsModeration: false }));
  const booking = await db.offerBooking.findUniqueOrThrow({ where: { offerId } });
  const before = await db.offerScheduleRule.findMany({ where: { offerBookingId: booking.id } });
  const exceptions = await db.offerScheduleException.findMany({ where: { offerBookingId: booking.id } });
  await assert.rejects(db.$transaction(tx => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: false,
    input: { classSchedule: { ...first, closedDates: [], groups: [first.groups[0], { ...first.groups[0], seats: 20 }] } },
  })), OfferScheduleValidationError);
  assert.deepEqual(await db.offerScheduleRule.findMany({ where: { offerBookingId: booking.id } }), before);
  assert.deepEqual(await db.offerScheduleException.findMany({ where: { offerBookingId: booking.id } }), exceptions);
});

test("смена типа на модерации не меняет живое расписание или операционные поля", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY", status: "PUBLISHED" });
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, input: classInput(), externalUrlNeedsModeration: false }));
  const before = await db.offerBooking.findUniqueOrThrow({ where: { offerId }, include: { rules: true, exceptions: true } });
  await assert.rejects(db.$transaction(tx => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: true, typeChangeRequiresModeration: true,
    input: { classSchedule: { kind: "dated", durationMin: 60, groups: [], period: null, closedDates: [], dates: [{ date: "2026-11-01", time: "12:00", seats: 10 }] } },
  })), OfferScheduleValidationError);
  assert.deepEqual(await db.offerBooking.findUniqueOrThrow({ where: { offerId }, include: { rules: true, exceptions: true } }), before);
  assert.equal(await db.offerSession.count({ where: { offerId } }), 0);
  // A type-only revision has no schedule to apply and remains allowed.
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, input: undefined, externalUrlNeedsModeration: true, typeChangeRequiresModeration: true }));
});

test("переход разовые → регулярные сохраняет заявки, но скрывает старые даты", async () => {
  const offerId = await newOffer({ productType: "ONE_TIME_ACTIVITY" });
  const session = await db.offerSession.create({ data: { offerId, startAt: new Date("2026-11-01T09:00Z"), endAt: new Date("2026-11-01T10:00Z") } });
  const request = await db.bookingRequest.create({ data: { businessId, publicationType: "OFFER", offerId, offerSessionId: session.id, customerName: "Parent", customerPhone: "+375291112233" } });
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, input: classInput(), externalUrlNeedsModeration: false }));
  assert.equal((await db.offerSession.findUniqueOrThrow({ where: { id: session.id } })).isCancelled, true);
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: request.id } })).offerSessionId, session.id);
  assert.deepEqual(await db.offerSession.findMany({ where: { offerId, ...publicOfferSessionWhere } }), []);
  // Returning to a dated schedule removes dormant recurring rules and revives the chosen date.
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: { classSchedule: {
    kind: "dated", durationMin: 60, groups: [], period: null, closedDates: [], dates: [{ date: "2026-11-01", time: "12:00", seats: 10 }],
  } } }));
  const booking = await db.offerBooking.findUniqueOrThrow({ where: { offerId } });
  assert.equal(await db.offerScheduleRule.count({ where: { offerBookingId: booking.id } }), 0);
  const visible = await db.offerSession.findMany({ where: { offerId, ...publicOfferSessionWhere } });
  assert.equal(visible.length, 1);
  assert.equal(visible[0].id, session.id);
  // A type-only approval must also hide historical dates before new rules are configured.
  await db.offer.update({ where: { id: offerId }, data: { productType: "REGULAR_ACTIVITY" } });
  assert.deepEqual(await db.offerSession.findMany({ where: { offerId, ...publicOfferSessionWhere } }), []);
  await db.offer.update({ where: { id: offerId }, data: { productType: null } });
  assert.equal(await db.offerSession.count({ where: { offerId, ...publicOfferSessionWhere } }), 1, "legacy offers remain visible");
});

test("одинаковое время с разными end-only периодами не теряется", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const groups = ["2026-10-31", "2026-11-30"].map((to, i) => ({ id: `end-only-${i}`, tariffs: [], days: [1], time: "17:00", seats: 10, period: { from: null, to } }));
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: { classSchedule: {
    kind: "recurring", durationMin: 60, groups, dates: [], period: null, closedDates: [],
  } } }));
  const booking = await db.offerBooking.findUniqueOrThrow({ where: { offerId } });
  assert.equal(await db.offerScheduleRule.count({ where: { offerBookingId: booking.id } }), 2);
});


test("у групп разная длительность: слоты и занятия заканчиваются по своей группе", async () => {
  const offerId = await newOffer({
    productType: "REGULAR_ACTIVITY", status: "PUBLISHED", bookingEnabled: true,
    bookingMode: "USE_PUBLICATION_SLOTS", publishedAt: new Date(),
  });
  const day = [1, 2, 3, 4, 5, 6, 7];
  const groups = [
    { id: `short-${run}`, tariffs: [], days: day, time: "10:00", seats: 5, durationMin: 45 },
    { id: `long-${run}`, tariffs: [], days: day, time: "12:00", seats: 5, durationMin: 90 },
  ];
  const apply = (next: typeof groups) => db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false,
    input: { bookingMethod: "USE_PUBLICATION_SLOTS", classSchedule: { kind: "recurring", durationMin: 45, groups: next, dates: [], period: null, closedDates: [] } } }));
  await apply(groups);
  const minutes = async (classGroupId: string) => {
    const from = new Date(Date.now() + 3 * 86_400_000);
    const result = await getSlots({ offerId, classGroupId, from, to: new Date(from.getTime() + 2 * 86_400_000), requestedSeats: 1 });
    const slots = Array.isArray(result) ? result : (result as { slots: Array<{ startsAt: Date; endsAt: Date }> }).slots;
    assert.ok(slots.length > 0);
    return [...new Set(slots.map(slot => (new Date(slot.endsAt).getTime() - new Date(slot.startsAt).getTime()) / 60_000))];
  };
  assert.deepEqual(await minutes(groups[0].id), [45]);
  assert.deepEqual(await minutes(groups[1].id), [90]);
  await apply([groups[0], { ...groups[1], durationMin: 120 }]);
  assert.deepEqual(await minutes(groups[0].id), [45]);
  assert.deepEqual(await minutes(groups[1].id), [120]);
});

test("две группы одновременно: собственные тарифы, квоты и транзакционное бронирование", async () => {
  const offerId = await newOffer({
    productType: "REGULAR_ACTIVITY", status: "PUBLISHED", bookingEnabled: true,
    bookingMode: "USE_PUBLICATION_SLOTS", publishedAt: new Date(),
  });
  const groupA = `group-a-${run}`, groupB = `group-b-${run}`;
  await db.$transaction((tx) => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: false,
    input: { classSchedule: {
      kind: "recurring", durationMin: 60, dates: [], period: null, closedDates: [],
      groups: [
        { id: groupA, days: [1], time: "17:00", seats: 2,
          tariffs: [{ id: `tariff-a-${run}`, title: "Разовое", price: "25", unit: "BYN" }] },
        { id: groupB, days: [1], time: "17:00", seats: 4,
          tariffs: [{ id: `tariff-b-${run}`, title: "Абонемент", price: "120", unit: "BYN", periodDays: 30 }] },
      ],
    } },
  }));
  const now = new Date();
  const future = new Date(now.getTime() + 14 * 86_400_000);
  future.setUTCDate(future.getUTCDate() + ((8 - future.getUTCDay()) % 7));
  const date = future.toISOString().slice(0, 10);
  const start = new Date(`${date}T14:00:00.000Z`);
  const end = new Date(start.getTime() + 60 * 60_000);
  const range = { offerId, from: new Date(start.getTime() - 1000), to: new Date(end.getTime() + 1000) };
  const beforeA = await getSlots({ ...range, classGroupId: groupA });
  const beforeB = await getSlots({ ...range, classGroupId: groupB });
  assert.equal(beforeA.find((item) => item.startsAt.getTime() === start.getTime())?.remainingSeats, 2);
  assert.equal(beforeB.find((item) => item.startsAt.getTime() === start.getTime())?.remainingSeats, 4);

  const hold = await reserveSlot({
    offerId, classGroupId: groupA, classTariffId: `tariff-a-${run}`,
    startsAt: start, endsAt: end, seats: 2, customerName: "Test Parent", customerPhone: "+375291112233",
    holdMinutes: 120,
  });
  const persisted = await db.bookingRequest.findUniqueOrThrow({ where: { id: hold.bookingId } });
  assert.equal(persisted.classGroupId, groupA);
  assert.equal(persisted.classTariffTitle, "Разовое");
  assert.equal((await getSlots({ ...range, classGroupId: groupA })).some((item) => item.startsAt.getTime() === start.getTime()), false);
  assert.equal((await getSlots({ ...range, classGroupId: groupB })).find((item) => item.startsAt.getTime() === start.getTime())?.remainingSeats, 4);
  await assert.rejects(reserveSlot({
    offerId, classGroupId: groupA, classTariffId: `tariff-a-${run}`,
    startsAt: start, endsAt: end, seats: 1, customerName: "Test Parent", customerPhone: "+375291112233",
    holdMinutes: 120,
  }), (error: unknown) => error instanceof SlotReservationError && error.code === "SLOT_UNAVAILABLE");
  await assert.rejects(reserveSlot({
    offerId, classGroupId: groupA, classTariffId: `tariff-b-${run}`,
    startsAt: start, endsAt: end, seats: 1, customerName: "Test Parent", customerPhone: "+375291112233",
    holdMinutes: 120,
  }), (error: unknown) => error instanceof SlotReservationError && error.code === "INVALID_SLOT");
});

test("онлайн-запись: только занятия с указанными местами; группа без тарифа бронируется", async () => {
  const groupId = `online-${run}`;
  const save = (offerId: string, seats: number | null) => db.$transaction(async (tx) => {
    // Как в роуте: сначала колонки оффера, затем расписание.
    await tx.offer.update({ where: { id: offerId }, data: scheduleOfferColumns({ bookingMethod: "USE_PUBLICATION_SLOTS" }) });
    await applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: {
      bookingMethod: "USE_PUBLICATION_SLOTS",
      classSchedule: { kind: "recurring", durationMin: 60, dates: [], period: null, closedDates: [],
        groups: [{ id: `${groupId}-${offerId}`, tariffs: [], days: [1], time: "17:00", seats }] },
    } });
  });
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY", status: "PUBLISHED", publishedAt: new Date() });
  await assert.rejects(save(offerId, null), OfferScheduleValidationError);
  assert.equal(await db.offerBooking.count({ where: { offerId } }), 0, "отказ откатывает всё сохранение");
  await assert.rejects(save(await newOffer({ productType: "PLACE_VISIT" }), 5), OfferScheduleValidationError);
  // A draft keeps unfinished progress.
  const draftId = await newOffer({ productType: "REGULAR_ACTIVITY", status: "DRAFT" });
  await save(draftId, null);
  // Submitting without a schedule payload is still refused.
  await db.offer.update({ where: { id: draftId }, data: { status: "PENDING" } });
  await assert.rejects(db.$transaction((tx) => applyOfferSchedule({ db: tx, offerId: draftId, input: undefined, externalUrlNeedsModeration: false })), OfferScheduleValidationError);

  await save(offerId, 3);
  const monday = new Date(Date.now() + 14 * 86_400_000);
  monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7));
  const startsAt = new Date(`${monday.toISOString().slice(0, 10)}T14:00:00.000Z`);
  const booked = await reserveSlot({
    offerId, classGroupId: `${groupId}-${offerId}`, startsAt, endsAt: new Date(startsAt.getTime() + 60 * 60_000),
    seats: 2, customerName: "Test Parent", customerPhone: "+375291112233", holdMinutes: 120,
  });
  assert.equal((await db.bookingRequest.findUniqueOrThrow({ where: { id: booked.bookingId } })).classGroupId, `${groupId}-${offerId}`);
});

test("повторное сохранение регулярного расписания не отменяет занятые и будущие слоты", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const group = { id: `keep-${run}`, tariffs: [], days: [1], time: "17:00", seats: 8 };
  const save = (groups: Array<typeof group>, closedDates: string[] = []) => db.$transaction(tx => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: false,
    input: { classSchedule: { kind: "recurring", durationMin: 60, groups, dates: [], period: null, closedDates } },
  }));
  await save([group]);
  // Понедельники, 17:00 по Минску.
  const booked = await db.offerSession.create({ data: { offerId, startAt: new Date("2027-02-01T14:00Z"), endAt: new Date("2027-02-01T15:00Z"), capacity: 8 } });
  const empty = await db.offerSession.create({ data: { offerId, startAt: new Date("2027-02-08T14:00Z"), endAt: new Date("2027-02-08T15:00Z"), capacity: 8 } });
  const request = await db.bookingRequest.create({ data: { businessId, publicationType: "OFFER", offerId, offerSessionId: booked.id, customerName: "Parent", customerPhone: "+375291112233" } });
  const state = () => db.offerSession.findUniqueOrThrow({ where: { id: booked.id }, select: { isCancelled: true, capacity: true } });

  await save([{ ...group, seats: 12 }]);
  assert.deepEqual(await state(), { isCancelled: false, capacity: 12 });
  assert.equal(await db.offerSession.count({ where: { id: empty.id } }), 0, "пустая сессия пересчитывается из правил");

  // Закрытая заявка место не держит: старое занятие скрывается, но не удаляется.
  await db.bookingRequest.update({ where: { id: request.id }, data: { status: "REJECTED" } });
  await save([group], ["2027-02-01"]);
  assert.equal((await state()).isCancelled, true, "закрытый день");
  await save([group]);
  assert.equal((await state()).isCancelled, false, "день снова открыт");
  await save([{ ...group, time: "18:00" }]);
  assert.equal((await state()).isCancelled, true, "времени больше нет в расписании");
  assert.equal((await db.bookingRequest.count({ where: { offerSessionId: booked.id } })), 1);
});

test("регулярное расписание: занятое место нельзя убрать молча", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const group = { id: `hold-${run}`, tariffs: [], days: [1], time: "17:00", seats: 8 };
  const twin = { ...group, id: `hold-twin-${run}` };
  type Extra = { closedDates?: string[]; period?: { from: string | null; to: string | null } | null; durationMin?: number };
  const save = (groups: Array<typeof group>, { closedDates = [], period = null, durationMin = 60 }: Extra = {}) => db.$transaction(tx => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: false,
    input: { classSchedule: { kind: "recurring", durationMin, groups, dates: [], period, closedDates } },
  }));
  await save([group, twin]);
  const startsAt = new Date("2027-02-01T14:00Z"), endsAt = new Date("2027-02-01T15:00Z");
  const session = await db.offerSession.create({ data: { offerId, startAt: startsAt, endAt: endsAt, capacity: 8 } });
  const request = await db.bookingRequest.create({ data: {
    businessId, publicationType: "OFFER", offerId, offerSessionId: session.id, classGroupId: group.id, startsAt, endsAt,
    status: "CONFIRMED", customerName: "Parent", customerPhone: "+375291112233",
  } });
  const refused = async (attempt: Promise<void>) => {
    await assert.rejects(attempt, (error: unknown) =>
      error instanceof OfferScheduleValidationError && /1 февраля.*17:00 \(записей: 1\)/.test(error.message) && !error.message.includes("Parent"));
    assert.equal((await db.offerSession.findUniqueOrThrow({ where: { id: session.id } })).isCancelled, false);
    assert.equal((await db.offerClassGroup.findUniqueOrThrow({ where: { id: group.id } })).active, true, "отказ откатывает всё");
  };
  await refused(save([{ ...group, time: "18:00" }, twin]));
  await refused(save([{ ...group, days: [2] }, twin]));
  await refused(save([twin]));
  await refused(save([group, twin], { closedDates: ["2027-02-01"] }));
  await refused(save([group, twin], { period: { from: null, to: "2027-01-31" } }));
  await refused(save([group, twin], { durationMin: 90 }));
  await refused(db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: { classSchedule: {
    kind: "dated", durationMin: 60, groups: [], period: null, closedDates: [], dates: [{ date: "2027-02-08", time: "17:00", seats: 5 }],
  } } })));

  await save([{ ...group, seats: 12, days: [1, 3] }]);
  // Неподтверждённая заявка держит место, только пока не истёк срок удержания.
  await db.bookingRequest.update({ where: { id: request.id }, data: { status: "NEW", holdUntil: new Date(Date.now() + 3_600_000) } });
  await refused(save([{ ...group, time: "18:00" }]));
  await db.bookingRequest.update({ where: { id: request.id }, data: { holdUntil: new Date(Date.now() - 1000) } });
  await save([{ ...group, time: "18:00" }]);
});

test("разовые занятия: дату с записью нельзя убрать молча", async () => {
  const offerId = await newOffer({ productType: "ONE_TIME_ACTIVITY" });
  const save = (dates: Array<{ date: string; time: string; seats: number | null }>, durationMin = 60) => db.$transaction(tx => applyOfferSchedule({
    db: tx, offerId, externalUrlNeedsModeration: false,
    input: { classSchedule: { kind: "dated", durationMin, groups: [], dates, period: null, closedDates: [] } },
  }));
  const kept = { date: "2027-02-06", time: "12:00", seats: 5 }, other = { date: "2027-02-13", time: "12:00", seats: 5 };
  await save([kept, other]);
  const session = await db.offerSession.findFirstOrThrow({ where: { offerId }, orderBy: { startAt: "asc" } });
  await db.bookingRequest.create({ data: { businessId, publicationType: "OFFER", offerId, offerSessionId: session.id, status: "CONFIRMED", customerName: "Parent", customerPhone: "+375291112233" } });
  await assert.rejects(save([other]), OfferScheduleValidationError);
  await assert.rejects(save([kept, other], 90), OfferScheduleValidationError);
  assert.equal(await db.offerSession.count({ where: { offerId, isCancelled: false } }), 2);
  await save([kept]);
  assert.equal(await db.offerSession.count({ where: { offerId } }), 1, "свободную дату убрать можно");
});

test("две группы с одним временем и общим периодом сохраняются", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const groups = [0, 1].map(i => ({ id: `same-period-${run}-${i}`, tariffs: [], days: [1], time: "17:00", seats: 10 }));
  await db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: { classSchedule: {
    kind: "recurring", durationMin: 60, groups, dates: [], closedDates: [], period: { from: "2027-01-11", to: "2027-05-31" },
  } } }));
  const booking = await db.offerBooking.findUniqueOrThrow({ where: { offerId } });
  assert.equal(await db.offerScheduleRule.count({ where: { offerBookingId: booking.id } }), 2);
});

test("«Занятия»: курс уходит из каталога, когда закончились все группы, лагеря и места туда не попадают", async () => {
  const now = new Date("2026-12-22T09:00:00Z");
  const rule = (validTo: string | null) => ({ weekday: 1, startMinutes: 600, endMinutes: 660, validTo: validTo ? new Date(`${validTo}T00:00:00Z`) : null });
  const withRules = (rules: ReturnType<typeof rule>[]) => ({ productType: "REGULAR_ACTIVITY", offerBooking: { create: { rules: { create: rules } } } });
  const listed = {
    noSchedule: await newOffer({ productType: "REGULAR_ACTIVITY" }),
    noRules: await newOffer(withRules([])),
    openEnded: await newOffer(withRules([rule("2026-12-01"), rule(null)])),
    lastDayToday: await newOffer(withRules([rule("2026-12-22")])),
    legacyUntyped: await newOffer({ productType: null }),
  };
  const hidden = {
    ended: await newOffer(withRules([rule("2026-12-01"), rule("2026-12-21")])),
    placeVisit: await newOffer({ productType: "PLACE_VISIT" }),
    camp: await newOffer({ productType: "CAMP" }),
    legacyCamp: await newOffer({ productType: null, campProgramType: "городской" }),
    party: await newOffer({ productType: "PARTY_SERVICE" }),
  };
  const rows = await db.offer.findMany({
    where: { AND: [buildClassesMembershipWhere(now), { id: { in: [...Object.values(listed), ...Object.values(hidden)] } }] },
    select: { id: true },
  });
  assert.deepEqual(rows.map((row) => row.id).sort(), Object.values(listed).sort());
});

test("вид тарифа сохраняется, а старый мастер без этого поля его не стирает", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY" });
  const save = (kind?: "TRIAL" | null) => db.$transaction(tx => applyOfferSchedule({ db: tx, offerId, externalUrlNeedsModeration: false, input: { classSchedule: {
    kind: "recurring", durationMin: 60, dates: [], closedDates: [], period: null,
    groups: [{ id: `kind-${run}`, days: [1], time: "17:00", seats: 10,
      tariffs: [{ id: `kind-tariff-${run}`, title: "Пробное", price: "0", unit: "занятие", ...(kind !== undefined ? { kind } : {}) }] }],
  } } }));
  const stored = async () => (await db.offerClassTariff.findUniqueOrThrow({ where: { id: `kind-tariff-${run}` } })).kind;
  await save("TRIAL");
  assert.equal(await stored(), "TRIAL");
  await save();
  assert.equal(await stored(), "TRIAL");
  await save(null);
  assert.equal(await stored(), null);
});

test("контент занятия пишется в колонки, старое предложение открывается с пустыми значениями", async () => {
  const offerId = await newOffer({ productType: "REGULAR_ACTIVITY", agePolicy: "SPECIFIC", ageMinMonths: 48, ageMaxMonths: 96 });
  const old = await db.offer.findUniqueOrThrow({ where: { id: offerId } });
  assert.deepEqual([old.classFormat, old.classLanguages, old.classAgeGroups, old.classGroupProfiles, old.classTeachers], [null, [], [], null, null]);
  assert.deepEqual([old.ageMinMonths, old.ageMaxMonths], [48, 96]);

  const save = (value: unknown) => db.offer.update({
    where: { id: offerId }, data: classContentOfferColumns(classContentInputSchema.parse(value), "REGULAR_ACTIVITY"),
  });
  const saved = await save({ format: "HYBRID", languages: ["english"], groups: [{ id: "g1", ageGroups: ["3-5"], format: "ONLINE" }], teachers: [{ id: "t1", name: "Анна", groupIds: ["g1"] }] });
  assert.deepEqual([saved.classFormat, saved.classAgeGroups, saved.ageMinMonths, saved.ageMaxMonths], ["HYBRID", ["3-5"], 36, 60]);
  assert.equal(readClassTeachers(saved.classTeachers)[0].name, "Анна");
  assert.equal((await save({ teachers: [] })).classTeachers, null);
});

test("база педагогов: чужой бизнес не видит, не меняет и не удаляет", async () => {
  await newOffer();
  const input = { name: "Анна", role: null, experienceMonths: 18, photoUrl: null, directions: [] };
  const teacher = await createBusinessTeacher(businessId, input);
  assert.deepEqual(await listBusinessTeachers("other-business"), []);
  assert.equal(await updateBusinessTeacher("other-business", teacher.id, { ...input, name: "Чужая" }), null);
  assert.equal(await archiveBusinessTeacher("other-business", teacher.id), false);
  assert.equal((await updateBusinessTeacher(businessId, teacher.id, { ...input, name: "Анна К." }))?.name, "Анна К.");
  assert.equal(await archiveBusinessTeacher(businessId, teacher.id), true);
  assert.deepEqual(await listBusinessTeachers(businessId), []);
});
