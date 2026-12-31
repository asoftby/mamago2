import assert from "node:assert/strict";
import test from "node:test";
import { waitingNote } from "./waitingNote";

const now = new Date("2026-12-29T09:00:00Z");

test("заявка называет срок ожидания и прошедшую дату записи", () => {
  assert.equal(waitingNote("2026-12-23T13:41:00Z", "2026-12-24T00:00:00Z", now), "Ждёт 6 дней · дата записи прошла");
  assert.equal(waitingNote("2026-12-28T10:00:00Z", "2026-12-29T00:00:00Z", now), "Ждёт 1 день");
  assert.equal(waitingNote("2026-12-29T06:00:00Z", null, now), "Ждёт с сегодняшнего дня");
});
