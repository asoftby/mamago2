/**
 * Tests for replaceActivitySessionsFromScheduleJson().
 *
 * The shared writer must still refuse to touch imported sessions (`source`
 * non-null). After an explicit manual takeover the same rows become
 * source:null; in that state a normal wizard resync is allowed and ticket
 * metadata is preserved only for unchanged occurrence instants.
 */
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { replaceActivitySessionsFromScheduleJson } from "./syncEventActivitySessions";

const BEFORE_SESSIONS = new Date("2026-09-01T00:00:00Z");

const SIMPLE_SCHEDULE = {
  scheduleItems: [{ date: "2026-10-01", startTime: "10:00" }],
};

type FakeSession = {
  source: string | null;
  title?: string | null;
  withdrawnAt?: Date | null;
  startsAt?: Date;
  buyUrl?: string | null;
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
  isSaleOpen?: boolean | null;
};

function makeFakePrisma(existingSessions: FakeSession[]) {
  const normalizedSessions = existingSessions.map((session, index) => ({
    id: `session-${index}`,
    title: session.title ?? null,
    withdrawnAt: session.withdrawnAt ?? null,
    startsAt: session.startsAt ?? new Date("2026-10-01T07:00:00.000Z"),
    source: session.source,
    buyUrl: session.buyUrl ?? null,
    priceMinCents: session.priceMinCents ?? null,
    priceMaxCents: session.priceMaxCents ?? null,
    isSaleOpen: session.isSaleOpen ?? null,
  }));

  const calls = {
    deleteManyCalled: false,
    createManyCalled: false,
    deleteManyWhere: undefined as unknown,
    createManyData: [] as unknown[],
    updateManyCalls: [] as Array<{ where: unknown; data: unknown }>,
    bulkUpdates: [] as Prisma.Sql[],
    reads: 0,
  };
  const prisma = {
    $executeRaw: async (sql: Prisma.Sql) => { calls.bulkUpdates.push(sql); return 0; },
    activitySession: {
      findMany: async () => { calls.reads++; return normalizedSessions; },
      updateMany: async (args: { where: unknown; data: unknown }) => { calls.updateManyCalls.push(args); return { count: 0 }; },
      deleteMany: async (args: { where: unknown }) => {
        calls.deleteManyCalled = true;
        calls.deleteManyWhere = args.where;
        return { count: 0 };
      },
      createMany: async (args: { data: unknown[] }) => {
        calls.createManyCalled = true;
        calls.createManyData = args.data;
        return { count: args.data.length };
      },
    },
  };
  return { prisma, calls };
}

async function testSkipsEntirelyWhenAnyImportedSessionExists() {
  const { prisma, calls } = makeFakePrisma([
    { source: null },
    { source: "abws-performances-event" },
  ]);

  const result = await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-imported",
    scheduleJson: SIMPLE_SCHEDULE,
  });

  assert.deepEqual(result, { count: 0, skipped: true });
  assert.equal(calls.deleteManyCalled, false);
  assert.equal(calls.createManyCalled, false);
}

async function testProceedsNormallyWhenNoSessionHasSource() {
  const { prisma, calls } = makeFakePrisma([{ source: null }]);

  const result = await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-ordinary",
    scheduleJson: SIMPLE_SCHEDULE,
  });

  assert.deepEqual(result, { count: 1, skipped: false });
  assert.equal(calls.deleteManyCalled, false);
  assert.equal(calls.createManyCalled, false);
}

async function testProceedsNormallyWhenNoSessionsExistYet() {
  const { prisma, calls } = makeFakePrisma([]);

  const result = await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-new",
    scheduleJson: SIMPLE_SCHEDULE,
  });

  assert.deepEqual(result, { count: 1, skipped: false });
  assert.equal(calls.deleteManyCalled, false);
  assert.equal(calls.createManyCalled, true);
}

async function testWithdrawalIsScopedToSourceNull() {
  const { prisma, calls } = makeFakePrisma([{ source: null, startsAt: new Date("2026-10-02T07:00:00Z") }]);

  await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-race",
    scheduleJson: SIMPLE_SCHEDULE,
    now: new Date("2026-09-01T00:00:00Z"),
  });

  assert.equal(calls.deleteManyCalled, false, "future session without booking may be saved by a family");
  assert.deepEqual(calls.updateManyCalls, [{
    where: { activityId: "activity-race", source: null, id: { in: ["session-0"] }, withdrawnAt: null },
    data: { withdrawnAt: new Date("2026-09-01T00:00:00Z") },
  }]);
}

async function testPreservesTicketMetadataForUnchangedInstant() {
  const { prisma, calls } = makeFakePrisma([
    {
      source: null,
      startsAt: new Date("2026-10-01T07:00:00.000Z"),
      buyUrl: "https://tickets.example/session-1",
      priceMinCents: 1200,
      priceMaxCents: 1800,
      isSaleOpen: true,
    },
  ]);

  await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-manual",
    scheduleJson: SIMPLE_SCHEDULE,
  });

  assert.equal(calls.deleteManyCalled, false);
  assert.equal(calls.createManyCalled, false);
}

async function testDoesNotMoveTicketMetadataToChangedInstant() {
  const { prisma, calls } = makeFakePrisma([
    {
      source: null,
      startsAt: new Date("2026-10-01T08:00:00.000Z"),
      buyUrl: "https://tickets.example/old-session",
      priceMinCents: 1200,
      priceMaxCents: 1800,
      isSaleOpen: true,
    },
  ]);

  await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "activity-manual-changed",
    scheduleJson: SIMPLE_SCHEDULE,
  });

  assert.deepEqual(calls.createManyData, [
    {
      activityId: "activity-manual-changed",
      startsAt: new Date("2026-10-01T07:00:00.000Z"),
    },
  ]);
}

async function testPastSessionsAreRetiredNotDestroyed() {
  const { prisma, calls } = makeFakePrisma([{source:null, startsAt:new Date("2026-09-01T10:00:00Z")}]);
  const now = new Date("2026-10-01T00:00:00Z");
  await replaceActivitySessionsFromScheduleJson({prisma:prisma as never,activityId:"historical",scheduleJson:SIMPLE_SCHEDULE,now});
  assert.equal(calls.deleteManyCalled, false);
  assert.deepEqual(calls.updateManyCalls,[{where:{activityId:"historical",source:null,id:{in:["session-0"]},withdrawnAt:null},data:{withdrawnAt:now}}]);
}

async function testExplicitTicketChangesPreserveSessionIdentity() {
  const old = "https://tickets.example/old";
  const next = "https://tickets.example/new";
  for (const buyUrl of [next, null]) {
    const { prisma, calls } = makeFakePrisma([{ source: null, buyUrl: old }]);
    await replaceActivitySessionsFromScheduleJson({
      prisma: prisma as never, activityId: "activity-manual",
      now: BEFORE_SESSIONS,
      scheduleJson: { scheduleItems: [{...SIMPLE_SCHEDULE.scheduleItems[0], buyUrl}] },
    });
    assert.equal(calls.deleteManyCalled, false);
    assert.equal(calls.createManyCalled, false);
    assert.deepEqual(calls.updateManyCalls, []);
    assert.equal(calls.bulkUpdates.length, 1);
    assert.deepEqual(calls.bulkUpdates[0].values, ["session-0", null, true, buyUrl, "activity-manual"]);
  }
  const { prisma, calls } = makeFakePrisma([{ source: "abws", buyUrl: old }]);
  await replaceActivitySessionsFromScheduleJson({prisma:prisma as never,activityId:"imported",
    scheduleJson:{scheduleItems:[{...SIMPLE_SCHEDULE.scheduleItems[0],buyUrl:next}]}});
  assert.deepEqual(calls.updateManyCalls, []);
  assert.deepEqual(calls.bulkUpdates, []);
}

async function testStartedSessionRetainsTicketLink() {
  const startsAt = new Date("2026-10-01T07:00:00Z");
  const { prisma, calls } = makeFakePrisma([{ source: null, startsAt, buyUrl: "https://tickets.example/old" }]);
  await replaceActivitySessionsFromScheduleJson({
    prisma: prisma as never,
    activityId: "historical-ticket",
    now: startsAt,
    scheduleJson: { scheduleItems: [{ ...SIMPLE_SCHEDULE.scheduleItems[0], buyUrl: "https://tickets.example/new" }] },
  });
  assert.deepEqual(calls.bulkUpdates, []);
  assert.deepEqual(calls.updateManyCalls, []);
  assert.equal(calls.createManyCalled, false);
}

async function testCreateIndividualTicket() {
  const { prisma, calls } = makeFakePrisma([]);
  const buyUrl = "https://tickets.example/new";
  await replaceActivitySessionsFromScheduleJson({prisma:prisma as never,activityId:"new",
    scheduleJson:{scheduleItems:[{...SIMPLE_SCHEDULE.scheduleItems[0],buyUrl}]}});
  assert.deepEqual(calls.createManyData,[{activityId:"new",startsAt:new Date("2026-10-01T07:00:00Z"),buyUrl}]);
}

async function testBoundedBulkUpdates() {
  for (const size of [100, 501]) {
    const existing = Array.from({ length: size }, (_, i) => ({
      source: null, startsAt: new Date(Date.UTC(2026, 9, 1 + i, 7)),
      buyUrl: "https://tickets.example/old", title: "Old",
      priceMinCents: 1200, isSaleOpen: false,
      withdrawnAt: i === 1 ? new Date("2026-09-01T00:00:00Z") : null,
    }));
    const scheduleItems = existing.map((session, i) => ({
      date: getLocalDateKey(session.startsAt), startTime: "10:00", title: "Title " + i,
      ...(i === 0 ? {} : { buyUrl: i === 1 ? null : "https://tickets.example/" + i }),
    }));
    const { prisma, calls } = makeFakePrisma(existing);
    const result = await replaceActivitySessionsFromScheduleJson({
      prisma: prisma as never, activityId: "bulk-event", now: BEFORE_SESSIONS, scheduleJson: { scheduleItems },
    });
    assert.deepEqual(result, { count: size, skipped: false });
    assert.equal(calls.reads, 1);
    assert.equal(calls.bulkUpdates.length, Math.ceil(size / 250));
    assert.deepEqual(calls.updateManyCalls, []);
    assert.equal(calls.deleteManyCalled, false);
    assert.equal(calls.createManyCalled, false);
    let total = 0;
    for (const query of calls.bulkUpdates) {
      assert.match(query.text, /UPDATE "ActivitySession"/);
      assert.match(query.text, /session\."activityId" = \$\d+/);
      assert.match(query.text, /session.source IS NULL/);
      assert.match(query.text, /CASE WHEN patch.set_url THEN patch.buy_url ELSE session\."buyUrl" END/);
      assert.equal(query.values.at(-1), "bulk-event");
      assert.ok(query.values.length <= 1001);
      const n = (query.values.length - 1) / 4;
      for (let j = 0; j < n; j++) {
        const i = total + j;
        assert.deepEqual(query.values.slice(j * 4, j * 4 + 4), [
          "session-" + i, "Title " + i, i !== 0, i < 2 ? null : "https://tickets.example/" + i,
        ]);
      }
      total += n;
    }
    assert.equal(total, size);
  }
  console.log("bulk session query count: 100 updates = 1 statement; 501 updates = 3 statements");
}

async function main() {
  await testPastSessionsAreRetiredNotDestroyed();
  await testSkipsEntirelyWhenAnyImportedSessionExists();
  await testProceedsNormallyWhenNoSessionHasSource();
  await testProceedsNormallyWhenNoSessionsExistYet();
  await testWithdrawalIsScopedToSourceNull();
  await testPreservesTicketMetadataForUnchangedInstant();
  await testDoesNotMoveTicketMetadataToChangedInstant();
  await testExplicitTicketChangesPreserveSessionIdentity();
  await testStartedSessionRetainsTicketLink();
  await testCreateIndividualTicket();
  await testBoundedBulkUpdates();
  console.log("syncEventActivitySessions tests: OK");
}

main().catch((error) => {
  console.error("syncEventActivitySessions tests: FAILED", error);
  process.exitCode = 1;
});
