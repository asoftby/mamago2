/**
 * Tests for replaceActivitySessionsFromScheduleJson().
 *
 * The shared writer must still refuse to touch imported sessions (`source`
 * non-null). After an explicit manual takeover the same rows become
 * source:null; in that state a normal wizard resync is allowed and ticket
 * metadata is preserved only for unchanged occurrence instants.
 */
import assert from "node:assert/strict";
import { replaceActivitySessionsFromScheduleJson } from "./syncEventActivitySessions";

const SIMPLE_SCHEDULE = {
  scheduleItems: [{ date: "2026-10-01", startTime: "10:00" }],
};

type FakeSession = {
  source: string | null;
  startsAt?: Date;
  buyUrl?: string | null;
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
  isSaleOpen?: boolean | null;
};

function makeFakePrisma(existingSessions: FakeSession[]) {
  const normalizedSessions = existingSessions.map((session, index) => ({
    id: `session-${index}`,
    title: null,
    withdrawnAt: null,
    startsAt: session.startsAt ?? new Date("2026-10-01T07:00:00.000Z"),
    source: session.source,
    buyUrl: session.buyUrl ?? null,
    priceMinCents: session.priceMinCents ?? null,
    priceMaxCents: session.priceMaxCents ?? null,
    isSaleOpen: session.isSaleOpen ?? null,
  }));

  const calls = {
    updates: [] as unknown[],
    deleteManyCalled: false,
    createManyCalled: false,
    deleteManyWhere: undefined as unknown,
    createManyData: [] as unknown[],
  };
  const prisma = {
    activitySession: {
      findMany: async () => normalizedSessions,
      updateMany: async (args: unknown) => { calls.updates.push(args); return { count: 0 }; },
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
  assert.deepEqual(calls.updates, [{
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
  assert.deepEqual(calls.updates,[{where:{activityId:"historical",source:null,id:{in:["session-0"]},withdrawnAt:null},data:{withdrawnAt:now}}]);
}

async function main() {
  await testPastSessionsAreRetiredNotDestroyed();
  await testSkipsEntirelyWhenAnyImportedSessionExists();
  await testProceedsNormallyWhenNoSessionHasSource();
  await testProceedsNormallyWhenNoSessionsExistYet();
  await testWithdrawalIsScopedToSourceNull();
  await testPreservesTicketMetadataForUnchangedInstant();
  await testDoesNotMoveTicketMetadataToChangedInstant();
  console.log("syncEventActivitySessions tests: OK");
}

main().catch((error) => {
  console.error("syncEventActivitySessions tests: FAILED", error);
  process.exitCode = 1;
});
