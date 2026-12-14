import assert from "node:assert/strict";
import type { SendNotificationResult } from "@/lib/notifications/domainContracts";
import type { PlanReminderCandidate } from "@/server/services/plan.service";
import { runPlanEventRemindersCore } from "./run-plan-event-reminders-core";
import { filterWithdrawnPlanOccurrences } from "./withdrawn-plan-occurrences";

function candidate(userId: string, startsAt: Date): PlanReminderCandidate {
  return {
    id: `plan_${userId}`,
    userId,
    activityId: `activity_${userId}`,
    date: "2026-08-27",
    startsAt,
    title: "Событие",
    coverImageUrl: null,
    createdAt: new Date("2026-08-20T00:00:00.000Z"),
    activity: null,
  };
}

const sentResult = {
  status: "SENT",
  notificationId: "n1",
  prepared: {} as never,
  deliveries: [],
} satisfies SendNotificationResult;

void (async () => {
  {
    const now = new Date("2026-08-27T12:00:00.000Z");
    const sends: Array<{ userId: string; timeZone?: string }> = [];
    const result = await runPlanEventRemindersCore(
      { now },
      {
        listPlanItemsDueForReminderFn: async () => [
          candidate("u30", new Date("2026-08-27T12:30:00.000Z")),
          candidate("u120", new Date("2026-08-27T14:00:00.000Z")),
          candidate("uLater", new Date("2026-08-27T15:00:00.000Z")),
          candidate("disabled", new Date("2026-08-27T14:00:00.000Z")),
        ],
        getReminderSettingsForUsersFn: async () =>
          new Map([
            ["u30", { enabled: true, offsetMinutes: 30, timeZone: "Europe/Minsk" }],
            ["u120", { enabled: true, offsetMinutes: 120, timeZone: "Europe/Amsterdam" }],
            ["uLater", { enabled: true, offsetMinutes: 120, timeZone: "Europe/Minsk" }],
            ["disabled", { enabled: false, offsetMinutes: 120, timeZone: "Europe/Minsk" }],
          ]),
        sendNotificationFn: async (input) => {
          sends.push({ userId: input.userId, timeZone: input.context.timeZone });
          return sentResult;
        },
      },
    );

    assert.equal(result.candidatesFound, 4);
    assert.equal(result.dueCandidates, 2);
    assert.equal(result.skippedSchedule, 2);
    assert.equal(result.sent, 2);
    assert.deepEqual(sends, [
      { userId: "u30", timeZone: "Europe/Minsk" },
      { userId: "u120", timeZone: "Europe/Amsterdam" },
    ]);
  }

  {
    const now = new Date("2026-08-27T12:00:00.000Z");
    let sent = false;
    const result = await runPlanEventRemindersCore(
      { now },
      {
        listPlanItemsDueForReminderFn: async () => [
          candidate("admin", new Date("2026-08-27T12:05:00.000Z")),
        ],
        getReminderSettingsForUsersFn: async () =>
          new Map([
            ["admin", { enabled: true, offsetMinutes: 5, timeZone: "Europe/Minsk" }],
          ]),
        sendNotificationFn: async () => {
          sent = true;
          return sentResult;
        },
      },
    );
    assert.equal(sent, true);
    assert.equal(result.results[0]?.offsetMinutes, 5);
  }

  {
    // Срок напоминания у самой записи важнее общего расписания пользователя (120 мин).
    const now = new Date("2026-08-27T12:00:00.000Z");
    const sends: string[] = [];
    const dueTimes: string[] = [];
    const result = await runPlanEventRemindersCore(
      { now },
      {
        listPlanItemsDueForReminderFn: async () => [
          { ...candidate("own15", new Date("2026-08-27T12:15:00.000Z")), reminderLeadMinutes: 15 },
          { ...candidate("fallback", new Date("2026-08-27T12:15:00.000Z")), reminderLeadMinutes: null },
        ],
        getReminderSettingsForUsersFn: async () =>
          new Map([
            ["own15", { enabled: true, offsetMinutes: 120, timeZone: "Europe/Minsk" }],
            ["fallback", { enabled: true, offsetMinutes: 120, timeZone: "Europe/Minsk" }],
          ]),
        sendNotificationFn: async (input) => {
          sends.push(input.userId);
          dueTimes.push(input.context.reminderDueAt?.toISOString() ?? "missing");
          return sentResult;
        },
      },
    );
    assert.deepEqual(sends, ["own15"]);
    assert.deepEqual(dueTimes, ["2026-08-27T12:00:00.000Z"]);
    assert.equal(result.results[0]?.offsetMinutes, 15);
  }

  {
    // Произвольные сроки: 5 минут, 1 час 30 минут и 24 часа.
    const now = new Date("2026-08-27T12:00:00.000Z");
    const sends: string[] = [];
    const result = await runPlanEventRemindersCore(
      { now },
      {
        listPlanItemsDueForReminderFn: async ({ windowEnd }) => {
          // Current reminder scheduler scans four weeks ahead for long custom offsets.
          assert.equal(windowEnd.toISOString(), "2026-09-24T12:10:00.000Z");
          return [
            { ...candidate("five", new Date("2026-08-27T12:05:00.000Z")), reminderLeadMinutes: 5 },
            { ...candidate("ninety", new Date("2026-08-27T13:30:00.000Z")), reminderLeadMinutes: 90 },
            { ...candidate("day", new Date("2026-08-28T12:00:00.000Z")), reminderLeadMinutes: 1440 },
          ];
        },
        getReminderSettingsForUsersFn: async () => new Map(),
        sendNotificationFn: async (input) => {
          sends.push(input.userId);
          return sentResult;
        },
      },
    );
    assert.deepEqual(sends, ["five", "ninety", "day"]);
    assert.deepEqual(result.results.map((row) => row.offsetMinutes), [5, 90, 1440]);
  }

  {
    // Дело назначено одному взрослому: копии для остальных членов семьи не уведомляем.
    const now = new Date("2026-08-27T12:00:00.000Z");
    const sends: string[] = [];
    const startsAt = new Date("2026-08-27T14:00:00.000Z");
    await runPlanEventRemindersCore(
      { now },
      {
        listPlanItemsDueForReminderFn: async () => [
          { ...candidate("adultA", startsAt), assigneeUserId: "adultA" },
          { ...candidate("adultB", startsAt), assigneeUserId: "adultA" },
          { ...candidate("adultC", startsAt), assigneeUserId: null },
        ],
        getReminderSettingsForUsersFn: async () =>
          new Map(
            ["adultA", "adultB", "adultC"].map((id) => [
              id,
              { enabled: true, offsetMinutes: 120, timeZone: "Europe/Minsk" },
            ]),
          ),
        sendNotificationFn: async (input) => {
          sends.push(input.userId);
          return sentResult;
        },
      },
    );
    assert.deepEqual(sends, ["adultA", "adultC"]);
  }


  {
    const startsAt = new Date("2026-08-27T14:00:00.000Z");
    const withdrawnAt = new Date("2026-08-26T14:00:00.000Z");
    const later = new Date("2026-08-27T15:00:00.000Z");
    const event = { type: "EVENT" };
    const rows = [
      { id: "withdrawn", activityId: "a", activity: event, startsAt },
      { id: "family-copy", activityId: "a", activity: event, startsAt },
      { id: "other-session", activityId: "a", activity: event, startsAt: later },
      { id: "active-alias", activityId: "b", activity: event, startsAt },
      { id: "missing", activityId: "c", activity: event, startsAt },
      { id: "suggested", activityId: "a", activity: event, startsAt, timeType: "SUGGESTED" },
      { id: "date-only", activityId: "a", activity: event, startsAt: null },
      { id: "manual", activityId: null, activity: null, startsAt },
    ];
    let calls = 0;
    const filtered = await filterWithdrawnPlanOccurrences(rows, async pairs => {
      calls++;
      assert.equal(pairs.length, 4, "dedupe family copies and skip non-session rows");
      return [
        { activityId: "a", startsAt, withdrawnAt },
        { activityId: "a", startsAt: later, withdrawnAt: null },
        { activityId: "b", startsAt, withdrawnAt },
        { activityId: "b", startsAt, withdrawnAt: null },
      ];
    });
    assert.equal(calls, 1);
    assert.deepEqual(filtered.map(row => row.id), [
      "other-session", "active-alias", "missing", "suggested", "date-only", "manual",
    ]);
    await filterWithdrawnPlanOccurrences([rows[7]!], async () => { throw new Error("no lookup for manual items"); });
  }

  console.log("run-plan-event-reminders tests: OK");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
