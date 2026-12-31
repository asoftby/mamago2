import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

test("calendar and manual routes require auth and keep domain logic in owner-scoped services", () => {
  for (const path of [
    "src/app/api/plan/calendar/route.ts",
    "src/app/api/plan/manual/route.ts",
    "src/app/api/plan/manual/[id]/route.ts",
  ]) {
    const source = read(path);
    assert.match(source, /getCurrentUser\(\)/);
    assert.match(source, /status: 401/);
    assert.match(source, /resolvePlanOwner\(user\.id\)/);
  }
  const createRoute = read("src/app/api/plan/manual/route.ts");
  assert.doesNotMatch(createRoute, /\.\.\.body/);
  assert.doesNotMatch(createRoute, /userId:\s*body/);
  assert.doesNotMatch(createRoute, /source:\s*body/);
});

test("My Plan uses bounded calendar ranges, URL date state, cached weeks, and visible navigation", () => {
  const page = read("src/app/(public)/me/plan/page.tsx");
  const client = read("src/app/(public)/me/plan/PlanPageClient.tsx");
  const strip = read("src/features/plan-calendar/MobileStrip.tsx");
  assert.doesNotMatch(page, /listAllPlanItems/);
  assert.match(page, /loadFamilyCalendarRange/);
  assert.match(client, /\/api\/plan\/calendar\?from=/);
  assert.match(client, /shouldFetchCalendarWeek/);
  assert.match(client, /history\.replaceState/);
  assert.match(client, /<PlanCalendar/);
  assert.match(strip, /select\(addDays\(value, -PER_VIEW\)\)/);
  assert.match(strip, /select\(addDays\(value, PER_VIEW\)\)/);
  assert.match(client, /Сегодня/);
});

test("plan day cards keep start time even without a booking badge", () => {
  const card = read("src/app/(public)/me/plan/PlanItemCard.tsx");
  assert.match(card, /entryDisplay\.time/);
  // Время — своя колонка таймлайна и не зависит от статуса брони.
  assert.match(card, /time=\{time \?\?/);
  assert.match(card, /bookingCaption\(item\.booking\)/);
});

test("manual and Telegram records can be edited through source-scoped endpoints", () => {
  const card = read("src/app/(public)/me/plan/PlanItemCard.tsx");
  const presentation = read("src/features/my-plan/lib/familyCalendar.ts");
  assert.match(presentation, /canEdit:\s*item\.source === "MANUAL" \|\| item\.source === "TELEGRAM_FORWARD"/);
  assert.match(card, /item\.source !== "TELEGRAM_FORWARD"/);
  assert.match(card, /\/api\/plan\/manual\//);
  assert.match(card, /presentation\.canEdit/);
  const dialog = read("src/app/(public)/me/plan/ManualPlanEntryDialog.tsx");
  assert.match(dialog, /item\.source === "TELEGRAM_FORWARD" \? "telegram" : "manual"/);
  const route = read("src/app/api/plan/telegram/[id]/route.ts");
  assert.match(route, /updateTelegramPlanEntry/);
  assert.doesNotMatch(route, /source:\s*body/);
});

test("manual edit and cancel send version and refresh after a conflict", () => {
  const dialog = read("src/app/(public)/me/plan/ManualPlanEntryDialog.tsx");
  const card = read("src/app/(public)/me/plan/PlanItemCard.tsx");
  const client = read("src/app/(public)/me/plan/PlanPageClient.tsx");
  const route = read("src/app/api/plan/manual/[id]/route.ts");
  const service = read("src/server/services/manualPlanEntry.service.ts");
  assert.match(dialog, /expectedUpdatedAt: item\.updatedAt/);
  assert.match(card, /expectedUpdatedAt: item\.updatedAt/);
  assert.match(dialog, /response\.status === 409/);
  assert.match(card, /res\.status === 409/);
  assert.match(client, /onConflict=\{/);
  assert.match(client, /router\.refresh\(\)/);
  assert.match(route, /error\.code === "CONFLICT" \? 409/);
  assert.match(service, /updatedAt: expected/);
  assert.match(service, /activePlanScopeFor\(owner\.userId\)/);
});

test("the full calendar refreshes the affected week after a notification or manual participation answer", () => {
  const client = read("src/app/(public)/me/plan/PlanPageClient.tsx");
  const notice = read("src/components/business/notifications/NotificationListItem.tsx");
  const mutation = read("src/features/my-plan/lib/externalParticipationClient.ts");
  assert.match(notice, /requestPlanRefetchForDate\(data\.date\)/);
  assert.match(mutation, /requestPlanRefetchForDate\(input\.date\)/);
  assert.match(client, /addEventListener\(MY_PLAN_REFETCH_DATE_EVENT, refreshAffectedWeek\)/);
  assert.match(client, /removeEventListener\(MY_PLAN_REFETCH_DATE_EVENT, refreshAffectedWeek\)/);
  assert.match(client, /loadWeek\(from, \{ force: true, invalidate: true \}\)/);
  assert.match(client, /previous\?\.abort\(\)/);
  assert.match(client, /pending\.get\(from\) !== controller \|\| controller\.signal\.aborted/);
  assert.match(client, /cache: "no-store"/);
});

test("calendar participation controls share the server cutoff while keeping stored confirmations visible", () => {
  const card = read("src/app/(public)/me/plan/PlanItemCard.tsx");
  const status = read("src/features/my-plan/components/ExternalParticipationStatus.tsx");
  const service = read("src/server/services/planExternalParticipation.service.ts");
  const clock = read("src/features/my-plan/hooks/useExternalParticipationNow.ts");
  assert.match(card, /canEditExternalParticipation\(item\.date, external\.startsAt, now\)/);
  assert.match(card, /external && !externalEditable\) \? null : planCardCta/);
  assert.match(card, /editable=\{externalEditable\}/);
  assert.match(status, /if \(!canEdit\) return <span/);
  assert.match(service, /!canEditExternalParticipation\(item\.date, occurrence\.startsAt, now\)/);
  assert.match(clock, /setTimeout\(update,/);
  assert.doesNotMatch(clock, /setInterval\(|fetch\(/);
});
