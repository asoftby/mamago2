import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import prisma from "@/lib/prisma";
import { addDaysLocal, localWallClockToUtc } from "@/lib/date/localDateKey";
import { loadBookableEventCardIds, loadMatchingEventCardSessions } from "./eventCardBookingAvailability";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) throw new Error("Disposable local PostgreSQL required");

test("card availability matches persisted configured future open sessions before truncation", async () => {
  const owner = await prisma.user.create({ data: { email: `card-${randomUUID()}@example.test` } });
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Card availability test" } });
  const now = new Date();
  const day = addDaysLocal(now, 7);
  const startsAt = localWallClockToUtc(day, "10:00");
  const scheduleJson = { participationMode: "time-slots", timeSlots: { dates: [{ isoDate: day, slots: [{ startTime: "10:00", capacity: 5 }] }] } };
  try {
    const source = await prisma.activity.create({ data: { ownerUserId: owner.id, businessId: business.id, status: "DRAFT", title: "Card test", shortDesc: "Test", type: "EVENT", scheduleMode: "ONE_TIME", bookingEnabled: true, bookingMode: "USE_PUBLICATION_SLOTS", scheduleJson } });
    await prisma.activitySession.createMany({ data: [
      { activityId: source.id, startsAt, isSaleOpen: false },
      { activityId: source.id, startsAt, withdrawnAt: now },
      { activityId: source.id, startsAt: localWallClockToUtc(day, "09:00") },
    ] });
    assert.deepEqual([...await loadBookableEventCardIds([source], now)], []);
    assert.deepEqual(await loadMatchingEventCardSessions(source, now), []);
    const open = await prisma.activitySession.create({ data: { activityId: source.id, startsAt: new Date(startsAt.getTime() + 20_000) } });
    assert.deepEqual([...await loadBookableEventCardIds([source, source], now)], [source.id]);
    assert.deepEqual((await loadMatchingEventCardSessions(source, now)).map(s => s.id), [open.id]);
    assert.deepEqual([...await loadBookableEventCardIds([source], new Date(startsAt.getTime() + 30_000))], []);
  } finally {
    await prisma.activity.deleteMany({ where: { businessId: business.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});
