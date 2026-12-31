import assert from "node:assert/strict";
import test from "node:test";
import { partyInviteText } from "./inviteText";

test("приглашение содержит только известное", () => {
  const full = partyInviteText({ childName: "Соня", date: "2027-02-06", time: "15:00–18:00", place: "Студия «Лофт»" });
  assert.match(full, /^Соня зовёт на день рождения!\nКогда: суббота, 6 февраля, 15:00–18:00\nГде: Студия «Лофт»\n/);
  const bare = partyInviteText({ childName: null, date: null, time: "15:00", place: null });
  assert.equal(bare, "Зовём на день рождения!\nПридёте? Ответьте, пожалуйста.");
});
