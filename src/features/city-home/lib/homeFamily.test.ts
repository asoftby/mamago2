import assert from "node:assert/strict";
import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";
import { looksLikeGirl, upcomingBirthday } from "./homeFamily";

const kid = (id: string, displayName: string, birthDate?: string): FamilyPersona => ({ id, kind: "child", displayName, birthDate });
const family = [kid("a", "Соня", "2020-02-10"), kid("b", "Степан", "2018-09-01"), kid("c", "Без даты")];
const now = new Date(2026, 11, 23);

assert.equal(upcomingBirthday(family, now)?.title, "Соне в феврале 7 лет");
assert.equal(upcomingBirthday([kid("d", "Лев", "2022-12-28")], now)?.title, "Льву в декабре 4 года");
// Прошедший в этом месяце — уже следующий год.
assert.equal(upcomingBirthday([kid("d", "Лев", "2022-12-01")], now)?.title, "Льву в декабре 5 лет");
assert.equal(upcomingBirthday([kid("e", "Ада", "2023-01-05")], now)?.title, "Аде в январе 4 года");
assert.equal(upcomingBirthday([family[1]!], now)?.title, "Степану в сентябре 9 лет");
assert.equal(upcomingBirthday([family[2]!], now), null);
for (const [name, dative] of [["Андрей", "Андрею"], ["Игорь", "Игорю"], ["Мария", "Марии"], ["Миша", "Мише"], ["Марко", "Марко"]]) {
  assert.equal(upcomingBirthday([kid("n", name!, "2020-02-10")], now)?.title, `${dative} в феврале 7 лет`);
}
assert.deepEqual(["Соня", "Любовь", "Степан", "Илья", "Саша"].map(looksLikeGirl), [true, true, false, false, false]);
console.log("homeFamily.test.ts: OK");
