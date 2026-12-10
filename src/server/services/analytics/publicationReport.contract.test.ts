import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const admin = read("src/app/api/admin/analytics/publications/[entityType]/[entityId]/route.ts");
const business = read("src/app/api/business/analytics/publications/[entityType]/[entityId]/route.ts");
const dialog = read("src/components/business/shared/PublicationStatisticsDialog.tsx");
for (const route of [admin, business]) {
  assert.match(route, /await getPublicationReport\(/);
  assert.match(route, /resolveBusinessStatsRange\(/);
  assert.match(route, /getPublicationPromotionPeriods\(/);
  assert.match(route, /"Cache-Control": "private, no-store"/);
}
assert.ok(admin.indexOf('user.role !== "ADMIN"') < admin.indexOf("await resolveReportPublication("));
assert.ok(admin.indexOf("await resolveReportPublication(") < admin.indexOf("await getPublicationReport("));
assert.ok(business.indexOf("if (!owns)") < business.indexOf("await getPublicationReport("));
assert.match(dialog, /viewer = "business"/);
assert.match(dialog, /viewer === "business" \? "\/dashboard" : undefined/);
for (const page of ["events", "places", "offers"]) {
  const file = read("src/app/admin/content/" + page + "/page.tsx");
  assert.match(file, /<AdminPublicationStatisticsButton/);
}
assert.match(read("src/components/admin/analytics/AdminAnalyticsContentPerformance.tsx"), /<PublicationStatisticsDialog[\s\S]*viewer="admin"/);
console.log("Shared publication report contract: OK");
