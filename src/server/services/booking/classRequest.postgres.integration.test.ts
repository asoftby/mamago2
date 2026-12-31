import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { loadClassCard } from "@/server/offers/classCard.service";
import { BookingNotFoundError, BookingValidationError, createPublicClassRequest } from "./booking.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("class request tests require a disposable localhost PostgreSQL DATABASE_URL");
}
process.env.APP_ENV = "test";
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const run = randomUUID().slice(0, 8);
const [owner, parent, stranger] = ["owner", "parent", "stranger"].map((name) => `cr-${name}-${run}`);
let businessId = "", placeId = "", offerId = "", otherOfferId = "", groupId = "", foreignGroupId = "", trialId = "", passId = "", childId = "", strangerChildId = "";

const offerData = (title: string) => ({
  kind: "SERVICE" as const, productType: "REGULAR_ACTIVITY" as const, title, placeId, status: "PUBLISHED" as const,
  bookingEnabled: true, bookingMode: "REQUEST_ONLY" as const, classFormat: "OFFLINE" as const,
});

before(async () => {
  await db.user.createMany({ data: [owner, parent, stranger].map((id) => ({ id, email: `${id}@example.test` })) });
  businessId = (await db.business.create({ data: { name: `cr-${run}`, ownerUserId: owner } })).id;
  placeId = (await db.place.create({ data: {
    title: `CR place ${run}`, shortDesc: "Test", createdByUserId: owner, ownerBusinessId: businessId,
    status: "PUBLISHED", activityTypes: [], ageTags: [], visitFormats: [],
  } })).id;
  offerId = (await db.offer.create({ data: offerData(`CR ${run}`) })).id;
  otherOfferId = (await db.offer.create({ data: offerData(`CR other ${run}`) })).id;
  groupId = (await db.offerClassGroup.create({ data: { offerId, title: "Малыши", position: 0 } })).id;
  foreignGroupId = (await db.offerClassGroup.create({ data: { offerId: otherOfferId, title: "Чужая", position: 0 } })).id;
  trialId = (await db.offerClassTariff.create({ data: { groupId, kind: "TRIAL", title: "Пробное", price: "0", unit: "PER_SESSION", position: 0 } })).id;
  passId = (await db.offerClassTariff.create({ data: { groupId, kind: "PASS", title: "Абонемент", price: "120", unit: "PER_MONTH", position: 1, visitsCount: 8, periodDays: 30 } })).id;
  childId = (await db.child.create({ data: { parentId: parent, name: "Ева", birthDate: new Date("2020-01-01") } })).id;
  strangerChildId = (await db.child.create({ data: { parentId: stranger, name: "Чужой" } })).id;
});

after(async () => {
  const offers = { in: [offerId, otherOfferId] };
  await db.bookingRequest.deleteMany({ where: { offerId: offers } });
  await db.offer.deleteMany({ where: { id: offers } });
  await db.child.deleteMany({ where: { parentId: { in: [parent, stranger] } } });
  if (placeId) await db.place.delete({ where: { id: placeId } });
  if (businessId) await db.business.delete({ where: { id: businessId } });
  await db.user.deleteMany({ where: { id: { in: [owner, parent, stranger] } } });
  await db.$disconnect();
});

const input = (extra: Partial<Parameters<typeof createPublicClassRequest>[0]> = {}) => ({
  offerId, classGroupId: groupId, classTariffId: trialId, childId, userId: parent,
  customerName: "Мария", customerPhone: "+375291234567", idempotencyKey: randomUUID(), ...extra,
});
const rejects = (field: string, extra: Parameters<typeof input>[0]) =>
  assert.rejects(createPublicClassRequest(input(extra)), (error) => error instanceof BookingValidationError && error.field === field);

test("карточка занятия доступна по опубликованному предложению и предлагает заявку", async () => {
  const card = await loadClassCard(offerId);
  assert.equal(card?.action, "REQUEST");
  assert.deepEqual(card?.groups[0].tariffs.map((tariff) => tariff.id), [trialId, passId]);
  await db.offer.update({ where: { id: otherOfferId }, data: { status: "DRAFT" } });
  assert.equal(await loadClassCard(otherOfferId), null);
  await assert.rejects(createPublicClassRequest(input({ offerId: otherOfferId, classGroupId: foreignGroupId })), BookingNotFoundError);
});

test("заявка хранит группу, тариф и ребёнка из базы и не занимает время", async () => {
  const result = await createPublicClassRequest(input({ classTariffId: passId }));
  const saved = await db.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } });
  assert.equal(saved.status, "NEW");
  assert.equal(saved.businessId, businessId);
  assert.deepEqual([saved.classGroupTitle, saved.classTariffTitle, saved.classTariffPrice], ["Малыши", "Абонемент", "120"]);
  assert.equal(saved.childName, "Ева");
  assert.equal(saved.childrenCount, 1);
  assert.deepEqual([saved.selectedSessionId, saved.offerSessionId], [null, null]);
});

test("повтор той же отправки возвращает первую заявку, другой состав с тем же ключом отклоняется", async () => {
  const request = input();
  const [first, second] = await Promise.all([createPublicClassRequest(request), createPublicClassRequest(request)]);
  assert.equal(first.bookingId, second.bookingId);
  await assert.rejects(createPublicClassRequest({ ...request, classTariffId: passId }), BookingValidationError);
});

test("чужая группа, чужой тариф и чужой ребёнок отклоняются", async () => {
  await rejects("classGroupId", { classGroupId: foreignGroupId });
  await rejects("classTariffId", { classTariffId: "missing" });
  await rejects("childId", { childId: strangerChildId });
  await rejects("childId", { userId: null });
  await rejects("childId", { childId: null });
});

test("гость указывает возраст ребёнка вручную", async () => {
  const result = await createPublicClassRequest(input({ userId: null, childId: null, childAge: 5, childName: "Лев" }));
  const saved = await db.bookingRequest.findUniqueOrThrow({ where: { id: result.bookingId } });
  assert.deepEqual([saved.userId, saved.childName, saved.childAge], [null, "Лев", 5]);
});

test("при выключенной онлайн-записи это заявка в «Записях»; «без записи» и чужой сайт — нет", async () => {
  for (const bookingMode of [null, "REQUEST_ONLY", "USE_PUBLICATION_DATES", "USE_PUBLICATION_SLOTS"] as const) {
    await db.offer.update({ where: { id: offerId }, data: { bookingEnabled: false, bookingMode } });
    assert.equal((await loadClassCard(offerId))?.action, "REQUEST");
    assert.equal((await createPublicClassRequest(input())).status, "NEW");
  }
  for (const bookingMode of ["NONE", "EXTERNAL"] as const) {
    await db.offer.update({ where: { id: offerId }, data: { bookingMode } });
    assert.notEqual((await loadClassCard(offerId))?.action, "REQUEST");
    await assert.rejects(createPublicClassRequest(input()), BookingNotFoundError);
  }
  await db.offer.update({ where: { id: offerId }, data: { bookingEnabled: true, bookingMode: "REQUEST_ONLY" } });
});

test("разовое занятие принимает только опубликованный будущий сеанс", async () => {
  const single = await db.offer.create({ data: { ...offerData(`CR single ${run}`), productType: "ONE_TIME_ACTIVITY" } });
  const startAt = new Date(Date.now() + 3 * 86_400_000);
  const session = await db.offerSession.create({ data: {
    offerId: single.id, startAt, endAt: new Date(startAt.getTime() + 3_600_000),
  } });
  const request = { offerId: single.id, classGroupId: null, classTariffId: null };
  const date = getLocalDateKey(startAt);
  const time = formatHHMM(startAt);
  try {
    assert.deepEqual((await loadClassCard(single.id))?.groups[0].upcoming, [{ date, time }]);
    await rejects("requestedDate", request);
    await rejects("requestedDate", { ...request, requestedDate: date });
    await rejects("requestedDate", { ...request, requestedDate: getLocalDateKey(new Date(startAt.getTime() + 86_400_000)), requestedTime: time });
    assert.equal((await createPublicClassRequest(input({ ...request, requestedDate: date, requestedTime: time }))).status, "NEW");
    await db.offerSession.update({ where: { id: session.id }, data: { isCancelled: true } });
    assert.equal((await loadClassCard(single.id))?.hasPublishedSchedule, true);
    assert.deepEqual((await loadClassCard(single.id))?.groups[0].upcoming, []);
    await rejects("requestedDate", { ...request, requestedDate: date });
  } finally {
    await db.bookingRequest.deleteMany({ where: { offerId: single.id } });
    await db.offer.delete({ where: { id: single.id } });
  }
});
