import { forWhomTitle, genitiveName } from "./whereTitle";
import assert from "node:assert/strict";
import { instrumentalName, whereToGoTitle } from "./whereTitle";

for (const [name, expected] of [
  ["Степан", "Степаном"], ["Соня", "Соней"], ["Лёша", "Лёшей"], ["Анна", "Анной"], ["Андрей", "Андреем"],
  ["Игорь", "Игорем"], ["Лев", "Львом"], ["Илья", "Ильёй"], ["Николь", "Николь"], ["Нико", "Нико"], ["Alex", "Alex"],
]) assert.equal(instrumentalName(name!), expected);

const family = [
  { id: "me", kind: "adult" as const, displayName: "Лёша" },
  { id: "a", kind: "child" as const, displayName: "Соня" },
  { id: "b", kind: "child" as const, displayName: "Степан" },
];
const title = (ids: string[], when = "") => whereToGoTitle(family, ids, "в Минске", when);
assert.equal(title([]), "Куда сходить с ребёнком в Минске");
assert.equal(title(["b"]), "Куда сходить со Степаном в Минске");
assert.equal(title(["a", "b"], " сегодня"), "Куда сходить с Соней и Степаном в Минске сегодня");
assert.equal(title(["me"]), "Куда сходить в Минске без детей");
assert.equal(title(["me"], " сегодня"), "Куда сходить в Минске без детей сегодня");
assert.equal(
  whereToGoTitle([...family, { id: "w", kind: "adult", displayName: "Аня" }], ["me", "w"], "в Минске"),
  "Куда сходить в Минске без детей",
);
assert.equal(title(["me", "b"]), "Куда сходить со Степаном в Минске");
assert.equal(title(["me", "a", "b"]), "Куда сходить с Соней и Степаном в Минске");
assert.equal(
  whereToGoTitle([...family, { id: "c", kind: "child", displayName: "Аня" }], ["a", "b", "c"], "в Минске"),
  "Куда сходить всей семьёй в Минске",
);

console.log("whereTitle tests: OK");

for (const [name, genitive] of [["Степан", "Степана"], ["Соня", "Сони"], ["Саша", "Саши"], ["Анна", "Анны"], ["Андрей", "Андрея"], ["Лев", "Льва"], ["Марко", "Марко"]]) {
  assert.equal(genitiveName(name!), genitive);
}
assert.equal(forWhomTitle("Занятия", [{ id: "s", kind: "child", displayName: "Степан" }], ["s"], "в Минске"), "Занятия для Степана в Минске");
assert.equal(forWhomTitle("Праздники", [], [], "в Минске"), null);
