import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prismaBase as db } from "@/lib/prisma";
import { loadEventAvailability } from "./eventAvailability";
import { eventTemporalScore } from "./eventTemporalRanking";

if (!process.env.DATABASE_URL) throw new Error("An isolated PostgreSQL DATABASE_URL is required");
const tag = `availability-${randomUUID()}`;
const now = new Date("2026-12-12T08:00:00Z");
const selectedStart = new Date("2026-12-12T21:00:00Z"); // 13 Dec, 00:00 Minsk
const selectedEnd = new Date("2026-12-13T21:00:00Z");
const session = (startsAt: string) => ({ startsAt: new Date(startsAt) });

async function main() {
  const owner = await db.user.create({ data: { email: `${tag}@example.invalid` } });
  try {
    const base = { ownerUserId: owner.id, title: tag, shortDesc: tag, type: "EVENT" as const, scheduleMode: "MULTI_DATE" as const, ageTags: [] };
    const [long, one, absent] = await Promise.all([
      db.activity.create({ data: base }),
      db.activity.create({ data: { ...base, scheduleMode: "ONE_TIME" } }),
      db.activity.create({ data: base }),
    ]);
    const active = [
      session("2026-12-12T20:55:00Z"), // Dec 12 local
      session("2026-12-12T21:05:00Z"), // Dec 13 local, 10 minutes later
      session("2026-12-13T09:00:00Z"), // Dec 13 local again
      ...Array.from({ length: 30 }, (_, i) => ({ startsAt: new Date(Date.UTC(2026, 11, 14 + i, 9)) })),
    ];
    await db.activitySession.createMany({ data: [
      ...Array.from({ length: 110 }, (_, i) => ({ activityId: long.id, startsAt: new Date(now.getTime() - (i + 1) * 3600000) })),
      ...active.map(s => ({ ...s, activityId: long.id })),
      { ...session("2027-03-01T09:00:00Z"), activityId: long.id, withdrawnAt: now },
      { ...session("2026-12-13T09:00:00Z"), activityId: one.id },
      { ...session("2026-12-13T12:00:00Z"), activityId: one.id },
      { ...session("2026-12-13T13:00:00Z"), activityId: absent.id, withdrawnAt: now },
    ] });
    const ids = [long.id, one.id, absent.id];
    const full = await loadEventAvailability(ids, now, now);
    const filtered = await loadEventAvailability(ids, now, selectedStart, selectedEnd);
    assert.equal(full.get(long.id)?.remainingDays, 32);
    assert.equal(filtered.get(long.id)?.remainingDays, 32, "filter changes proximity, never scarcity");
    assert.equal(filtered.get(long.id)?.lastOccurrenceAt.toISOString(), active.at(-1)?.startsAt.toISOString());
    assert.equal(filtered.get(long.id)?.nextOccurrenceAt?.toISOString(), "2026-12-12T21:05:00.000Z");
    assert.equal(filtered.get(one.id)?.remainingDays, 1, "two sessions on the same local date are one day");
    assert.equal(filtered.has(absent.id), false, "withdrawn dates are not availability");
    const rank = (id: string) => eventTemporalScore({ now, rankStart: selectedStart, rankEnd: selectedEnd, nextOccurrenceAt: null, availability: filtered.get(id) ?? null });
    assert.ok(rank(one.id) > rank(long.id) + 12);
    const empty = await loadEventAvailability(ids, now, new Date("2027-03-01T00:00:00Z"));
    assert.equal(empty.get(long.id)?.nextOccurrenceAt, null);
    assert.equal(empty.get(long.id)?.remainingDays, 32);
    assert.equal((await loadEventAvailability([], now, now)).size, 0);
    console.log("Event availability PostgreSQL regressions: OK");
  } finally {
    await db.activity.deleteMany({ where: { ownerUserId: owner.id } });
    await db.user.delete({ where: { id: owner.id } });
    await db.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
