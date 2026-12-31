import assert from "node:assert/strict";
import test from "node:test";
import { upcomingBirthday } from "./upcomingBirthday";

const now = new Date(2026, 11, 29);

test("считает ближайший день рождения", () => {
  assert.deepEqual(upcomingBirthday("2020-02-10", now), { turns: 7, month: 1 });
  assert.deepEqual(upcomingBirthday("2017-12-31", now), { turns: 9, month: 11 });
  // Сегодняшний ещё не прошёл, вчерашний — уже в следующем году.
  assert.equal(upcomingBirthday("2020-12-29", now)?.turns, 6);
  assert.equal(upcomingBirthday("2020-12-28", now)?.turns, 7);
  // Известен только месяц: в течение месяца день рождения считаем предстоящим.
  assert.equal(upcomingBirthday("2020-12", now)?.turns, 6);
  assert.equal(upcomingBirthday("нет даты", now), null);
});
