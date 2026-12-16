import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { before, after } from "node:test";
import { PrismaClient } from "@prisma/client";
import { createCaptureInboxProcessor } from "./captureProcessor";
import { parseSavedScheduleCommand, SAVED_SCHEDULE_RULE } from "./savedScheduleCommand";
import { finishSavedScheduleMutation, prepareSavedScheduleMutation, renderSavedSchedulePreview } from "./savedScheduleMutation.service";
import { decodeCallback } from "./callbackCodec";
import { readPilotSchedule } from "./scheduleRead";
import { matchesPilotCallbackOrigin } from "./captureCallbackOrigin";
import { createFromDraft, discardInboxDraft, PlanEntryError } from "@/server/services/planEntry.service";
import { getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import type { ParsedCallback } from "./telegramUpdateParser";

const db = new PrismaClient();
const run = randomUUID();
const actor = { userId: "saved-actor-" + run };
const adult = { userId: "saved-adult-" + run };
const stranger = { userId: "saved-stranger-" + run };
const familyId = "saved-family-" + run;
const chat = 700000000 + Math.floor(Math.random() * 100000000);
const now = new Date("2026-12-16T08:00:00Z");
const start = new Date("2026-12-18T14:00:00Z");
const end = new Date("2026-12-18T15:00:00Z");
const originalFlag = process.env.FAMILY_CORE_READS;
let seq = 0;
const messageId = 72;
const callback: ParsedCallback = { kind: "callback", callbackQueryId: "qa", data: null, chatId: chat, fromUserId: chat, messageId };
const moveText = 'Перенеси «Хоккей» с 18.12.2026 17:00 на 19.12.2026 18:00';
const cancelText = 'Отмени «Хоккей» 18.12.2026 17:00';

before(async () => {
  process.env.FAMILY_CORE_READS = "1";
  await db.user.createMany({ data: [actor, adult, stranger].map(({ userId }) => ({ id: userId, email: userId + "@example.test" })) });
  await db.family.create({ data: { id: familyId, memberships: { create: [{ userId: actor.userId, role: "OWNER" }, { userId: adult.userId }] } } });
  await db.telegramConnection.create({ data: { userId: actor.userId, environment: "DEV", botUsername: "test_bot", telegramUserId: String(chat), telegramChatId: String(chat), isActive: true } });
});
after(async () => {
  if (originalFlag === undefined) delete process.env.FAMILY_CORE_READS; else process.env.FAMILY_CORE_READS = originalFlag;
  const ids = [actor.userId, adult.userId, stranger.userId];
  await db.inboxItem.deleteMany({ where: { userId: { in: ids } } });
  await db.planItem.deleteMany({ where: { userId: { in: ids } } });
  await db.telegramConnection.deleteMany({ where: { userId: { in: ids } } });
  await db.family.deleteMany({ where: { id: familyId } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});
async function resetPlans() {
  await db.planItem.deleteMany({ where: { userId: { in: [actor.userId, adult.userId, stranger.userId] } } });
}
async function seed(over: Partial<{ userId: string; familyId: string | null; visibility: "PRIVATE" | "FAMILY"; source: "MANUAL" | "TELEGRAM_FORWARD" | "CATALOG"; addedByBooking: boolean; startsAt: Date; endsAt: Date }> = {}) {
  return db.planItem.create({ data: {
    userId: actor.userId, familyId, source: "TELEGRAM_FORWARD", entryType: "ACTIVITY",
    title: "Хоккей", date: "2026-12-18", startsAt: start, endsAt: end, notes: "synthetic note",
    reminderEnabled: true, reminderLeadMinutes: 60, reminderAt: new Date("2026-12-18T13:00:00Z"),
    ...over,
  } });
}
async function preview(text: string) {
  const item = await db.inboxItem.create({ data: {
    userId: actor.userId, environment: "DEV", telegramChatId: BigInt(chat), sourceKind: "TEXT",
    anchorAt: now, anchorIsForward: false, debounceUntil: now,
    status: "PROCESSING", ruleCodes: [], cardMessageId: messageId,
    purgeAfter: new Date(now.getTime() + 86400000),
    parts: { create: { environment: "DEV", telegramUpdateId: BigInt(chat) * BigInt(10000) + BigInt(++seq),
      telegramMessageId: 10 + seq, kind: "TEXT", text, position: 0 } },
  } });
  let calls = 0;
  let cards = 0;
  await createCaptureInboxProcessor({
    db, now: () => now, schedulePilotForUser: () => true,
    models: () => ({ fast: "synthetic", strong: null, responseFormat: "json_object" }),
    openrouter: { async chat() { calls++; throw new Error("model should not be used"); } },
    telegram: { async getFile() { throw new Error("no photos"); }, async downloadFile() { throw new Error("no photos"); } },
    context: { db, city: { findCityIdBySlug: async () => null }, places: { publicPlaceWhere: getPublicPublishedPlaceWhere() } },
    presenter: { async present() { cards++; } },
  }).process(item.id);
  assert.equal(calls, 0, "direct command never calls model");
  const ready = await db.inboxItem.findUniqueOrThrow({ where: { id: item.id } });
  assert.equal(ready.status, "DRAFT_READY");
  assert.ok(ready.ruleCodes.includes(SAVED_SCHEDULE_RULE));
  assert.equal(cards, 1);
  const card = renderSavedSchedulePreview(ready.id, ready.draftVersion, ready.draft);
  assert.ok(card);
  assert.equal(card.replyMarkup.inline_keyboard.length, 1);
  assert.deepEqual(decodeCallback(card.replyMarkup.inline_keyboard[0]![0]!.callback_data), {
    kind: "inbox", action: "sm", inboxItemId: ready.id, revision: ready.draftVersion,
  });
  return ready;
}
const reload = (id: string) => db.planItem.findUniqueOrThrow({ where: { id } });

test("strict saved commands: Minsk time, invalid days, compound commands and draft edits", () => {
  const parsed = parseSavedScheduleCommand(moveText);
  assert.equal(parsed?.kind, "move");
  assert.equal(parsed?.from.toISOString(), start.toISOString());
  assert.equal(parsed?.kind === "move" && parsed.to.toISOString(), "2026-12-19T15:00:00.000Z");
  assert.equal(parseSavedScheduleCommand("перенеси на 19:00"), null);
  assert.equal(parseSavedScheduleCommand('Отмени «Хоккей» 31.02.2026 17:00'), null);
  assert.equal(parseSavedScheduleCommand(cancelText + " и удалите завтра"), null);
  assert.equal(parseSavedScheduleCommand('Отмени «Хоккей» 18.12.2026 24:00'), null);
});

test("preview does not mutate; concurrent confirmations move exactly once and keep duration, reminder, notes", async () => {
  await resetPlans();
  const row = await seed({ userId: adult.userId });
  const draft = await preview(moveText);
  await assert.rejects(() => createFromDraft(actor, draft.id, { expectedRevision: draft.draftVersion }),
    (error: unknown) => error instanceof PlanEntryError && error.code === "INVALID_DRAFT");
  assert.equal(await discardInboxDraft(actor, draft.id, draft.draftVersion), "already_handled");
  assert.equal((await reload(row.id)).startsAt?.toISOString(), start.toISOString());
  for (const [cb, env, revision] of [
    [{ ...callback, messageId: messageId + 1 }, "DEV", draft.draftVersion],
    [{ ...callback, fromUserId: chat + 1 }, "DEV", draft.draftVersion],
    [callback, "PROD", draft.draftVersion],
    [callback, "DEV", draft.draftVersion + 1],
    [callback, "DEV", undefined],
  ] as const) {
    assert.equal((await finishSavedScheduleMutation(db, actor, env, cb, draft.id, revision, true, now)).status, "stale");
  }
  const results = await Promise.all([1, 2].map(() => finishSavedScheduleMutation(db, actor, "DEV", callback, draft.id, draft.draftVersion, true, now)));
  assert.deepEqual(results.map(r => r.status).sort(), ["moved", "stale"]);
  const updated = await reload(row.id);
  assert.equal(updated.date, "2026-12-19");
  assert.equal(updated.startsAt?.toISOString(), "2026-12-19T15:00:00.000Z");
  assert.equal(updated.endsAt?.toISOString(), "2026-12-19T16:00:00.000Z");
  assert.equal(updated.reminderAt?.toISOString(), "2026-12-19T14:00:00.000Z");
  assert.equal(updated.notes, row.notes);
  assert.equal(updated.userId, adult.userId);
  assert.equal(updated.source, "TELEGRAM_FORWARD");
  const inbox = await db.inboxItem.findUniqueOrThrow({ where: { id: draft.id }, include: { parts: true } });
  assert.equal(inbox.status, "CONFIRMED");
  assert.equal(inbox.draft, null);
  assert.ok(inbox.parts.every(p => p.text === null));
});

test("cancel is soft; declining, expiry, unlinked connection, revision change or departed member never mutate", async () => {
  await resetPlans();
  const row = await seed({ userId: adult.userId, source: "MANUAL" });
  const decline = await preview(cancelText);
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, decline.id, decline.draftVersion, false, now)).status, "discarded");
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, decline.id, decline.draftVersion, true, now)).status, "stale");
  const expired = await preview(cancelText);
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, expired.id, expired.draftVersion, true, new Date(now.getTime() + 600001))).status, "stale");
  const conflict = await preview(cancelText);
  await db.planItem.update({ where: { id: row.id }, data: { notes: "concurrent change" } });
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, conflict.id, conflict.draftVersion, true, now)).status, "stale");
  const disconnected = await preview(cancelText);
  await db.telegramConnection.updateMany({ where: { userId: actor.userId }, data: { isActive: false } });
  try {
    assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, disconnected.id, disconnected.draftVersion, true, now)).status, "stale");
  } finally { await db.telegramConnection.updateMany({ where: { userId: actor.userId }, data: { isActive: true } }); }
  const departed = await preview(cancelText);
  await db.familyMembership.updateMany({ where: { userId: actor.userId, familyId }, data: { leftAt: now } });
  try {
    assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, departed.id, departed.draftVersion, true, now)).status, "stale");
  } finally { await db.familyMembership.updateMany({ where: { userId: actor.userId, familyId }, data: { leftAt: null } }); }
  assert.equal((await reload(row.id)).status, "CONFIRMED");
  const valid = await preview(cancelText);
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, valid.id, valid.draftVersion, true, now)).status, "cancelled");
  const cancelled = await reload(row.id);
  assert.equal(cancelled.status, "CANCELLED");
  assert.ok(cancelled.cancelledAt);
  assert.equal(cancelled.reminderAt, null);
});

test("foreign and other adult's PRIVATE rows are invisible; ambiguity and booking-related rows are not actionable", async () => {
  await resetPlans();
  const cmd = parseSavedScheduleCommand(cancelText)!;
  await seed({ userId: adult.userId, visibility: "PRIVATE" });
  await seed({ userId: stranger.userId, familyId: null });
  assert.equal((await prepareSavedScheduleMutation(db, actor, cmd, now)).ok, false);
  await seed({ addedByBooking: true });
  assert.equal((await prepareSavedScheduleMutation(db, actor, cmd, now)).ok, false);
  await seed();
  assert.equal((await prepareSavedScheduleMutation(db, actor, cmd, now)).ok, false);
});

test("a displayed calendar minute matches seconds, but two same-minute records never select one silently", async () => {
  await resetPlans();
  const actualStart = new Date("2026-12-18T14:00:30.000Z");
  const row = await seed({ startsAt: actualStart, endsAt: new Date("2026-12-18T15:00:30.000Z") });
  const cmd = parseSavedScheduleCommand(cancelText)!;
  const prepared = await prepareSavedScheduleMutation(db, actor, cmd, now);
  assert.ok(prepared.ok);
  assert.equal(prepared.preview.from, actualStart.toISOString());
  await seed();
  assert.equal((await prepareSavedScheduleMutation(db, actor, cmd, now)).ok, false);
  await db.planItem.deleteMany({ where: { userId: actor.userId, id: { not: row.id } } });
  const d = await preview(cancelText);
  assert.equal((await finishSavedScheduleMutation(db, actor, "DEV", callback, d.id, d.draftVersion, true, now)).status, "cancelled");
});

test("saved schedule displays a catalog title when the PlanItem has no title snapshot", async () => {
  await resetPlans();
  const activity = await db.activity.create({ data: {
    ownerUserId: actor.userId, title: "Тестовое событие <в планe>", shortDesc: "synthetic",
    type: "EVENT", scheduleMode: "ONE_TIME", ageTags: [],
  } });
  try {
    await db.planItem.create({ data: { userId: actor.userId, familyId, source: "CATALOG", activityId: activity.id, title: null,
      date: "2026-12-18", startsAt: start } });
    const text = await readPilotSchedule(db, actor.userId, "Покажи мой план на неделю", now);
    assert.ok(text?.includes("Тестовое событие &lt;в планe&gt;"));
    assert.ok(!text?.includes("Запись в плане"));
  } finally {
    await resetPlans();
    await db.activity.delete({ where: { id: activity.id } });
  }
});

test("versioned pilot card actions require the original chat, sender, environment, message, revision and expiry", async () => {
  await resetPlans();
  await seed();
  const d = await preview(moveText);
  const decoded = { kind: "inbox", action: "add", inboxItemId: d.id, revision: d.draftVersion } as const;
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", callback, decoded, now), true);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "PROD", callback, decoded, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, adult, "DEV", callback, decoded, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", { ...callback, chatId: chat + 1, fromUserId: chat + 1 }, decoded, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", { ...callback, fromUserId: chat + 1 }, decoded, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", { ...callback, messageId: messageId + 1 }, decoded, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", callback, { ...decoded, revision: d.draftVersion + 1 }, now), false);
  assert.equal(await matchesPilotCallbackOrigin(db, actor, "DEV", callback, decoded, new Date(now.getTime() + 86400001)), false);
});

test("visible catalog fallback titles contribute to ambiguity without becoming mutable", async () => {
  await resetPlans();
  const activity = await db.activity.create({ data: {
    ownerUserId: actor.userId, title: "Хоккей", shortDesc: "synthetic",
    type: "EVENT", scheduleMode: "ONE_TIME", ageTags: [],
  } });
  try {
    await db.planItem.create({ data: { userId: actor.userId, familyId, source: "CATALOG", activityId: activity.id,
      title: null, date: "2026-12-18", startsAt: start } });
    const cmd = parseSavedScheduleCommand(cancelText)!;
    assert.equal((await prepareSavedScheduleMutation(db, actor, cmd, now)).ok, false);
    await seed();
    const ambiguous = await prepareSavedScheduleMutation(db, actor, cmd, now);
    assert.equal(ambiguous.ok, false);
    if (!ambiguous.ok) assert.match(ambiguous.message, /несколько записей/);
  } finally {
    await resetPlans();
    await db.activity.delete({ where: { id: activity.id } });
  }
});
