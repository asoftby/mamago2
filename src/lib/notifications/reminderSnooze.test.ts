import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSnooze } from "./reminderSnooze";

test("паузы растут: 3, 7, 14 и дальше по 14 дней", () => {
  let snooze = null;
  const days = [];
  for (let i = 0; i < 4; i += 1) {
    snooze = nextSnooze(snooze, 0);
    days.push(snooze.until / 86_400_000);
  }
  assert.deepEqual(days, [3, 7, 14, 14]);
});
