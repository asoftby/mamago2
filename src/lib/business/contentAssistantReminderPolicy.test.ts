import { test } from "node:test";
import assert from "node:assert/strict";
import { contentAssistantReminderDueAt, isContentAssistantReminderWindow, shouldSendContentAssistantReminder } from "./contentAssistantReminderPolicy";

const start = new Date("2026-12-09T08:00:00Z");
test("reminders back off by 3, 7, 14 and 30 days", () => {
  for (const [count, days] of [[0, 3], [1, 7], [2, 14], [3, 30], [8, 30]]) {
    assert.equal(contentAssistantReminderDueAt(start, count).getTime() - start.getTime(), days * 86400000);
  }
});
test("send window is weekdays 11:00–11:59 Minsk", () => {
  assert.equal(isContentAssistantReminderWindow(start), true);
  assert.equal(isContentAssistantReminderWindow(new Date("2026-12-12T08:00:00Z")), false);
  assert.equal(isContentAssistantReminderWindow(new Date("2026-12-09T09:00:00Z")), false);
});
test("no reminder after activity, opt-out, completion or before due time", () => {
  const input = { now: start, nextDueAt: start, hasRecommendations: true, hasContentActivity: false, telegramEnabled: true };
  assert.equal(shouldSendContentAssistantReminder(input), true);
  assert.equal(shouldSendContentAssistantReminder({ ...input, hasContentActivity: true }), false);
  assert.equal(shouldSendContentAssistantReminder({ ...input, telegramEnabled: false }), false);
  assert.equal(shouldSendContentAssistantReminder({ ...input, hasRecommendations: false }), false);
  assert.equal(shouldSendContentAssistantReminder({ ...input, nextDueAt: new Date(start.getTime() + 1) }), false);
});
