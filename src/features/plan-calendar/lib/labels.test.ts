import assert from "node:assert/strict";
import { dayAriaLabel, recordsCountLabel } from "./labels";

assert.equal(dayAriaLabel("2026-10-08", { today: true, count: 2 }), "Четверг, 8 октября, сегодня, записей: 2");
assert.equal(dayAriaLabel("2026-10-09", { today: false, count: 0 }), "Пятница, 9 октября, записей: 0");
assert.equal(recordsCountLabel(1), "1 запись");
assert.equal(recordsCountLabel(3), "3 записи");
console.log("plan-calendar labels.test.ts ok");
