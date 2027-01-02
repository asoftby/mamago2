import assert from "node:assert/strict";
import { planAudienceLabel } from "./planAudienceLabel";

assert.equal(planAudienceLabel([], false), "Для всех");
assert.equal(planAudienceLabel(["Вы"], false), "Для вас");
assert.equal(planAudienceLabel(["Степан"], false), "Для Степана");
assert.equal(planAudienceLabel(["Таисия"], false), "Для Таисии");
assert.equal(planAudienceLabel(["Вы", "Степан"], false), "Для выбранных");
assert.equal(planAudienceLabel([], true), "Для выбранных");
console.log("planAudienceLabel: ok");
