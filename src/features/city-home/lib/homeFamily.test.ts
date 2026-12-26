import assert from "node:assert/strict";
import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";
import { upcomingBirthday } from "./homeFamily";

const kid = (id: string, displayName: string, birthDate?: string): FamilyPersona => ({ id, kind: "child", displayName, birthDate });
const family = [kid("a", "Соня", "2020-02-10"), kid("b", "Степан", "2018-09-01"), kid("c", "Без даты")];
const now = new Date(2026, 11, 23);

assert.equal(upcomingBirthday(family, now)?.title, "Соня: 7 лет в феврале");
assert.equal(upcomingBirthday([kid("d", "Лев", "2022-12-01")], now)?.title, "Лев: день рождения в декабре");
assert.equal(upcomingBirthday([kid("e", "Ада", "2023-01-05")], now)?.title, "Ада: 4 года в январе");
assert.equal(upcomingBirthday([family[1], family[2]], now), null);
console.log("homeFamily.test.ts: OK");
