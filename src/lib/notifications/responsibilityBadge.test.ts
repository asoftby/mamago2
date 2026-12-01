import assert from "node:assert/strict";
import test from "node:test";
import { getNotificationResponsibilityBadge, getVisibleNotificationAudienceFilters } from "./responsibilityBadge";

test("responsibility badges reflect persisted audience across all three roles", () => {
  for (const [audience, label] of [["USER", "Личное"], ["BUSINESS", "Бизнес"], ["ADMIN", "Администрирование"]] as const) {
    assert.deepEqual(
      getNotificationResponsibilityBadge({ type: "DIRECT_NEW_MESSAGE", audience }).label,
      label,
    );
  }
});

test("administrative support and moderation notifications are never labeled Business", () => {
  assert.equal(getNotificationResponsibilityBadge({ type: "SUPPORT_STAFF_MESSAGE", audience: "ADMIN" }).audience, "ADMIN");
  assert.equal(getNotificationResponsibilityBadge({ type: "ADMIN_MODERATION_ITEM_CREATED", audience: null }).audience, "ADMIN");
});

test("missing historical audience falls back to registry type", () => {
  assert.equal(getNotificationResponsibilityBadge({ type: "SUPPORT_BUSINESS_REPLY", audience: null }).audience, "BUSINESS");
});

test("available filters follow the authenticated API audience list", () => {
  assert.deepEqual(getVisibleNotificationAudienceFilters(["USER", "ADMIN"]).map(([key]) => key), ["ALL", "USER", "ADMIN"]);
  assert.deepEqual(getVisibleNotificationAudienceFilters(["USER", "BUSINESS", "ADMIN"]).map(([key]) => key), ["ALL", "USER", "BUSINESS", "ADMIN"]);
  assert.deepEqual(getVisibleNotificationAudienceFilters([]).map(([key]) => key), ["ALL"]);
});
