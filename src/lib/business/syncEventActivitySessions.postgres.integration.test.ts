import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { replaceActivitySessionsFromScheduleJson } from "./syncEventActivitySessions";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Session bulk update tests require disposable localhost PostgreSQL");
}

test("100 distinct URLs use one UPDATE, retaining session identity and ticket metadata", async () => {
  const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  const updates: string[] = [];
  const now = new Date("2026-12-01T00:00:00Z");
  prisma.$on("query", ({ query }) => {
    if (/UPDATE\s+"ActivitySession"\s+AS session/.test(query)) updates.push(query);
  });
  const rollback = new Error("Rollback isolated fixture");
  try {
    await assert.rejects(prisma.$transaction(async (tx) => {
      const owner = await tx.user.create({ data: { email: `session-bulk-${randomUUID()}@example.test` } });
      const makeEvent = () => tx.activity.create({
        data: { ownerUserId: owner.id, title: "Test", shortDesc: "Test", type: "EVENT", scheduleMode: "ONE_TIME", status: "DRAFT" },
      });
      const event = await makeEvent();
      const foreign = await makeEvent();
      const originals = Array.from({ length: 100 }, (_, i) => ({
        activityId: event.id, startsAt: new Date(Date.UTC(2027, 0, 1 + i, 7)),
        title: "Old", buyUrl: "https://tickets.example/old",
        priceMinCents: 1200, priceMaxCents: 1800, isSaleOpen: false,
        withdrawnAt: i === 1 ? new Date("2026-12-01T00:00:00Z") : null,
      }));
      await tx.activitySession.createMany({ data: originals });
      const untouched = await tx.activitySession.create({ data: {
        ...originals[0], activityId: foreign.id, source: "fixture-import", externalId: randomUUID(),
      } });
      const before = await tx.activitySession.findMany({ where: { activityId: event.id }, orderBy: { startsAt: "asc" } });
      const items = originals.map((row, i) => ({
        date: getLocalDateKey(row.startsAt), startTime: "10:00", title: `Show '${i}'`,
        buyUrl: `https://tickets.example/${i}?sig=a'b`,
      }));
      const result = await replaceActivitySessionsFromScheduleJson({ prisma: tx, now, activityId: event.id, scheduleJson: { scheduleItems: items } });
      assert.deepEqual(result, { count: 100, skipped: false });
      assert.equal(updates.length, 1);
      const after = await tx.activitySession.findMany({ where: { activityId: event.id }, orderBy: { startsAt: "asc" } });
      assert.deepEqual(after, before.map((row, i) => ({ ...row, title: items[i].title, buyUrl: items[i].buyUrl, withdrawnAt: null })));
      const changed = items.map((item, i) => i === 0
        ? { date: item.date, startTime: item.startTime, title: "Preserved" }
        : i === 1 ? { ...item, buyUrl: null } : item);
      await replaceActivitySessionsFromScheduleJson({ prisma: tx, now, activityId: event.id, scheduleJson: { scheduleItems: changed } });
      assert.equal(updates.length, 2);
      const mixed = await tx.activitySession.findMany({ where: { activityId: event.id }, orderBy: { startsAt: "asc" } });
      assert.deepEqual(mixed, after.map((row, i) => i === 0 ? { ...row, title: "Preserved" } : i === 1 ? { ...row, buyUrl: null } : row));
      assert.deepEqual(await replaceActivitySessionsFromScheduleJson({ prisma: tx, now, activityId: foreign.id, scheduleJson: { scheduleItems: items } }), { count: 0, skipped: true });
      assert.equal(updates.length, 2);
      assert.deepEqual(await tx.activitySession.findUniqueOrThrow({ where: { id: untouched.id } }), untouched);
      throw rollback;
    }, { timeout: 15000 }), (error) => error === rollback);
  } finally {
    await prisma.$disconnect();
  }
});
