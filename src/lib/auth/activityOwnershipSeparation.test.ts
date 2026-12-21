import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCanonicalActivityBusinessId, buildActivityManageWhereForUser } from "./activityAccess";

test("event organizer retains management scope when venue belongs to another business", () => {
  const activity = { placeId: "venue", businessId: "theatre" };
  const place = { ownerBusinessId: "venue-owner" };
  assert.equal(resolveCanonicalActivityBusinessId(activity, place), "theatre");
});

test("venue owner does not gain access to another business's event through place relation", () => {
  const where = buildActivityManageWhereForUser("user", ["venue-owner"]);
  assert.deepEqual(where, { OR: [{ businessId: { in: ["venue-owner"] } }] });
});
