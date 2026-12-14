import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { NOTIFICATION_REGISTRY } from "@/lib/notifications/notificationRegistry";

test("support notifications are separate from Direct and routed to correct surfaces", () => {
  const business = NOTIFICATION_REGISTRY.SUPPORT_BUSINESS_REPLY;
  const staff = NOTIFICATION_REGISTRY.SUPPORT_STAFF_MESSAGE;
  assert.equal(business.surface, "BUSINESS");
  assert.equal(business.audience, "BUSINESS");
  assert.equal(business.defaultChannels.inApp, true);
  assert.equal(business.defaultChannels.telegram, true, "business Telegram is opt-in through existing connection");
  assert.equal(business.defaultChannels.email, false);
  assert.equal(business.resolveHref?.({}), "/business/support");
  assert.equal(staff.surface, "ADMIN");
  assert.equal(staff.audience, "ADMIN");
  assert.equal(staff.defaultChannels.inApp, true);
  assert.equal(staff.defaultChannels.telegram, true, "staff alerts require a linked administrator Telegram account");
  assert.equal(staff.telegram.enabledByDefault, true);
  assert.equal(staff.resolveHref?.({}), "/admin/support");
});

test("support notifications await delivery and include dual-role admin business senders", () => {
  const source = readFileSync("src/server/support/supportNotifications.ts", "utf8");
  assert.match(source, /!staffMessage && recipientId === params\.senderId/);
  assert.match(source, /waitForDelivery: true/);
});
