import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveCanonicalActivityBusinessId,
  buildActivityManageWhereForUser,
  coalesceActivityBusinessIdFromPlace,
} from "./activityAccess";
import { withdrawnSessionIdsForSchedule } from "@/server/services/events/foreignSessionBookings";
import { resolveActivityBusinessIdForCreate } from "./activityBusinessResolution";

test("event organizer retains management scope when venue belongs to another business", () => {
  const activity = { placeId: "venue", businessId: "theatre" };
  const place = { ownerBusinessId: "venue-owner" };
  assert.equal(resolveCanonicalActivityBusinessId(activity, place), "theatre");
});

test("venue owner does not gain access to another business's event through place relation", () => {
  const where = buildActivityManageWhereForUser("user", ["venue-owner"]);
  assert.deepEqual(where, { OR: [{ businessId: { in: ["venue-owner"] } }] });
});

test("class create still inherits the venue owner business", () => {
  assert.equal(coalesceActivityBusinessIdFromPlace({ ownerBusinessId: "venue-owner" }, null), "venue-owner");
});

test("event create resolution ignores the venue owner business", () => {
  assert.equal(resolveActivityBusinessIdForCreate({
    placeOwnerBusinessId: "venue-owner",
    requestedBusinessId: null,
    userBusinessId: "theatre",
  }), "theatre");
});

test("removed schedule sessions are detected by occurrence instant", () => {
  const startsAt = new Date("2026-12-22T09:00:00.000Z");
  assert.deepEqual(
    withdrawnSessionIdsForSchedule(
      [{ id: "session-1", startsAt, withdrawnAt: null }],
      { dates: ["2026-12-22"], startTime: "12:00" },
    ),
    [],
  );
  assert.deepEqual(
    withdrawnSessionIdsForSchedule(
      [{ id: "session-1", startsAt, withdrawnAt: null }],
      { dates: ["2026-12-23"], startTime: "12:00" },
    ),
    ["session-1"],
  );
});
