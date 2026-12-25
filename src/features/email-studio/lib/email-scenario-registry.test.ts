import assert from "node:assert/strict";
import { test } from "node:test";
import { NotificationType } from "@prisma/client";
import { NOTIFICATION_REGISTRY, NOTIFICATION_SCENARIO_REGISTRY } from "@/lib/notifications/notificationRegistry";
import { DIRECT_EMAIL_SCENARIOS, EMAIL_SCENARIO_REGISTRY } from "./email-scenario-registry";

test("inventory covers every persisted notification type without duplicate IDs", () => {
  const keys = EMAIL_SCENARIO_REGISTRY.filter((row) => row.kind === "NOTIFICATION" || row.kind === "UNREGISTERED").map((row) => row.id.slice("NOTIFICATION:".length));
  assert.deepEqual([...keys].sort(), Object.values(NotificationType).sort());
  assert.equal(new Set(EMAIL_SCENARIO_REGISTRY.map((row) => row.id)).size, EMAIL_SCENARIO_REGISTRY.length);
  for (const row of EMAIL_SCENARIO_REGISTRY.filter((item) => item.kind === "UNREGISTERED")) {
    assert.equal(NOTIFICATION_REGISTRY[row.id.slice("NOTIFICATION:".length)], undefined);
    assert.equal(row.scenarioKey, null);
    assert.equal(row.studioType, null);
    assert.equal(row.audience, "UNKNOWN");
  }
  for (const row of EMAIL_SCENARIO_REGISTRY.filter((item) => item.kind === "NOTIFICATION")) {
    assert.ok(row.scenarioKey);
    const entry = NOTIFICATION_REGISTRY[row.scenarioKey];
    assert.equal(row.audience, entry.audience);
    assert.ok(row.policy.startsWith(entry.defaultChannels.email ? "EMAIL по умолчанию включён" : "EMAIL по умолчанию выключен"));
  }
});

test("mapped scenario overrides exist, direct-only codes stay distinct", () => {
  for (const row of EMAIL_SCENARIO_REGISTRY) {
    if (row.scenarioKey) assert.ok(NOTIFICATION_SCENARIO_REGISTRY[row.scenarioKey]?.defaults.EMAIL, row.id);
  }
  assert.deepEqual(DIRECT_EMAIL_SCENARIOS.map((row) => row.id).sort(), [
    "VERIFY_EMAIL", "RESET_PASSWORD", "WELCOME_EMAIL", "BUSINESS_INVITE", "FAMILY_INVITE",
    "MIGRATED_ACCOUNT_ACTIVATION", "WISHLIST_RELEASED", "WISHLIST_THANKS", "BROADCAST_EMAIL",
  ].sort());
  assert.equal(DIRECT_EMAIL_SCENARIOS.find((row) => row.id === "WELCOME_EMAIL")?.studioType, "WELCOME");
  for (const id of ["BUSINESS_INVITE", "FAMILY_INVITE"]) {
    const row = DIRECT_EMAIL_SCENARIOS.find((item) => item.id === id);
    assert.equal(row?.studioType, id);
    assert.equal(row?.scenarioKey, null, "direct delivery is not a NotificationTemplate override");
  }
  assert.ok(EMAIL_SCENARIO_REGISTRY.some((row) => row.id === "NOTIFICATION:WELCOME"));
  assert.ok(EMAIL_SCENARIO_REGISTRY.some((row) => row.id === "PLAN:PLAN_TOMORROW_DIGEST"));
  assert.equal(DIRECT_EMAIL_SCENARIOS.find((row) => row.id === "MIGRATED_ACCOUNT_ACTIVATION")?.scenarioKey, null);
});
