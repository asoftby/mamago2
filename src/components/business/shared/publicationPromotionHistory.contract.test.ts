import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const route = read("src/app/api/business/analytics/publications/[entityType]/[entityId]/route.ts");
const dialog = read("src/components/business/shared/PublicationStatisticsDialog.tsx");
const service = read("src/server/services/promotion/boostPerformance.service.ts");
const list = read("src/server/services/business/businessEventsList.service.ts");
assert.ok(route.indexOf("if (!owns)") < route.indexOf('get("section") === "boost"'));
assert.ok(route.indexOf('get("section") === "boost"') < route.indexOf("const range = resolveBusinessStatsRange"));
assert.doesNotMatch(route.slice(route.indexOf("const range = resolveBusinessStatsRange")), /getPublicationPromotionPeriods|promotionPeriods:/);
assert.match(dialog, /if \(!started\) return;/);
assert.match(dialog, /onToggle=\{event => \{ if \(event.currentTarget.open\) setStarted\(true\)/);
assert.match(dialog, /\}, \[started, cursor, entityType, entityId, key, viewer, onSpans\]\)/);
assert.match(service, /take: PROMOTION_HISTORY_PAGE_SIZE \+ 1/);
assert.match(service, /businessId: params.businessId/);
assert.equal((service.match(/\$queryRaw/g) ?? []).length, 1);
assert.doesNotMatch(service, /userEvent\.groupBy|Promise\.all\(boosts/);
assert.match(list, /getActiveBoostEndByActivityIds\(activityIds, now\)/);
assert.doesNotMatch(list, /getPromotionPerformanceByActivityIds|getPublicationPromotionPeriods/);
// История фильтруется по бизнесу: платная покупка обязана его записать.
for (const file of ["boostPurchase", "eventBoostPurchase"]) {
  assert.match(read(`src/server/services/billing/${file}.service.ts`), /boost\.create\(\{\s*data: \{[^}]*businessId: params\.businessId/);
}
console.log("Publication Boost lazy history contract: OK");
