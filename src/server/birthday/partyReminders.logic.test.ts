import assert from "node:assert/strict";
import { dueReminder } from "./partyReminders.logic";

const start = new Date("2026-12-05T12:00:00Z");
const before = (hours: number) => new Date(start.getTime() - hours * 3_600_000);
assert.equal(dueReminder(start, before(72)), null);
assert.equal(dueReminder(start, before(48)), "48h");
assert.equal(dueReminder(start, before(10)), "48h");
assert.equal(dueReminder(start, before(3)), "3h");
assert.equal(dueReminder(start, before(0.5)), "3h");
assert.equal(dueReminder(start, before(0)), null, "no reminder once the party started");
console.log("partyReminders.logic.test.ts: OK");
