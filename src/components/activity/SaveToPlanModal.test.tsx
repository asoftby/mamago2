/**
 * Regression coverage for the Article "idea-only" save UI (no date picker,
 * ever) vs. the untouched Activity/Event date-slider flow.
 * No jsdom/RTL in this repo's test harness (see ArticleGallery.test.tsx), so
 * clicks aren't simulated — this asserts on the static markup for presence/
 * absence of the date-picker UI and required copy. Click → onCommit wiring
 * for Article is covered separately in persistArticleSave.test.ts.
 *
 * Run: npx tsx src/components/activity/SaveToPlanModal.test.tsx
 */
import { IdeaCollectionStep } from "./IdeaCollectionStep";
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  SaveToPlanPickerBody,
  withInheritedSaveSearchContext,
  type SaveToPlanResult,
  type SaveScenario,
  type SaveToPlanPickerBodyProps,
} from "./SaveToPlanModal";

function render(props: Omit<SaveToPlanPickerBodyProps, "onCommit" | "onClose">): string {
  return renderToStaticMarkup(
    <SaveToPlanPickerBody {...props} onCommit={() => {}} onClose={() => {}} />,
  );
}

const articleScenario: SaveScenario = {
  kind: "quickdate",
  title: "Детская зона MamaGo на фестивале огня Феникс",
  ideaOnly: true,
};

// Save inherits search intent without a second audience selection or a required
// audience gate. Privacy remains independent of the selected search context.
{
  const plan = { action: "plan", dateISO: "2030-12-12", timeSlotId: "slot-1" } as const;
  const personas = [{ id: "adult" }, { id: "child-a" }, { id: "child-b" }];
  const context = (selectedPersonaIds: string[], loading = false) => ({
    personas, selectedPersonaIds, loading,
  });
  assert.deepEqual(withInheritedSaveSearchContext(plan, context(["child-a"])),
    { ...plan, selectedPersonaIds: ["child-a"] });
  assert.deepEqual(withInheritedSaveSearchContext(plan, context(["adult", "child-b"]), "PRIVATE"),
    { ...plan, selectedPersonaIds: ["adult", "child-b"], visibility: "PRIVATE" });
  assert.deepEqual(withInheritedSaveSearchContext(plan, context([])),
    { ...plan, selectedPersonaIds: [] });
  assert.deepEqual(withInheritedSaveSearchContext(plan, context(["stale", "child-a"])),
    { ...plan, selectedPersonaIds: ["child-a"] });
  assert.deepEqual(withInheritedSaveSearchContext(plan, context(["child-a"], true)),
    { ...plan, selectedPersonaIds: [] });
  assert.deepEqual(withInheritedSaveSearchContext(plan, null),
    { ...plan, selectedPersonaIds: [] });
  const idea: SaveToPlanResult = { action: "ideas" };
  assert.equal(withInheritedSaveSearchContext(idea, context(["child-a"]), "FAMILY"), idea);
}

// Plan save asks for a date; a single date is preselected and ready to confirm.
{
  const date = addDaysLocal(getLocalDateKey(), 5);
  const one = render({ scenario: { kind: "quickdate", title: "Событие", eventPlanDateOptions: [date] } });
  assert.ok(one.includes("В план: "), "date confirmation exists");
  assert.ok(!/<button\b[^>]*\bdisabled=""/.test(one), "free-search save is enabled");

  const many = render({
    scenario: { kind: "quickdate", title: "Событие", eventPlanDateOptions: [date, addDaysLocal(date, 1)] },
  });
  assert.ok(many.includes("Выберите день"), "no silent default date");
}

// ── Article: unsaved state ──────────────────────────────────────────────────
{
  const html = render({ scenario: articleScenario, isIdea: false, inPlan: false });

  // Тот же экран «Куда сохранить?», что и у событий, без стрелки «назад».
  assert.ok(html.includes("Куда сохранить"), "shared save-to-ideas screen");
  assert.ok(html.includes("Детская зона MamaGo на фестивале огня Феникс"), "article title present");
  assert.ok(html.includes("Сохранить в идеи"), "single action: save to ideas");
  assert.ok(!html.includes('aria-label="Назад"'), "no back on the only step");

  // Date-picker UI must be entirely absent — not just hidden via CSS.
  assert.ok(!html.includes("Показать все"), "no 'show all dates' button");
  assert.ok(!html.includes("или без даты"), "no 'or without date' divider text");
  assert.ok(!html.includes("Время по записи"), "no time-chip/session UI");
  assert.ok(!html.includes("В какой"), "no date-slider heading");
  assert.ok(!html.includes("напомнить"), "no date-slider heading");
  // Activity's default IdeasRow copy must not leak into the Article view.
  assert.ok(!html.includes("или без даты"), "article still has no date selection");
}

// ── Article: already saved as idea ──────────────────────────────────────────
{
  const html = render({ scenario: articleScenario, isIdea: true, inPlan: false });

  assert.ok(html.includes("Применить"), "collection selection remains available");
  assert.ok(html.includes("Убрать из идей"), "removal remains available");

  // No upsell to plan a date, and no date UI at all, even if legacy
  // inPlan/planDate state existed.
  assert.ok(!html.includes("Готовы выбрать день"), "no plan-upsell nudge for articles");
  assert.ok(!html.includes("Запланировать"), "no schedule-from-idea action for articles");
}

// ── Article: ideaOnly ignores any legacy inPlan/planDate state ──────────────
{
  const html = render({
    scenario: articleScenario,
    isIdea: false,
    inPlan: true,
    planDate: "2026-01-01",
    planItemId: "legacy-plan-item",
  });
  assert.ok(!html.includes("Показать все"), "no date UI even with legacy inPlan state");
  assert.ok(!html.includes("В план"), "no plan-management view for articles");
  assert.ok(html.includes("Сохранить в идеи"), "still offers idea save");
}

// ── Activity/Event regression: date UI must be unaffected ──────────────────
const activityScenario: SaveScenario = {
  kind: "quickdate",
  title: "Мастер-класс по лепке",
  eventPlanDateOptions: [
    "2026-09-01",
    "2026-09-02",
    "2026-09-03",
    "2026-09-04",
    "2026-09-05",
    "2026-09-06",
    "2026-09-07",
  ],
};

{
  const html = render({ scenario: activityScenario, isIdea: false, inPlan: false });

  assert.ok(html.includes("Когда идём?"), "date heading for activities");
  assert.ok((html.match(/data-iso=/g)?.length === 6) && !html.includes("Другая дата"), "six dates fit: all are tiles, no extra button");
  const longer = render({ scenario: { ...activityScenario, eventPlanDateOptions: Array.from({ length: 7 }, (_, i) => addDaysLocal(getLocalDateKey(), i)) }, isIdea: false, inPlan: false });
  assert.ok(longer.includes("Другая дата"), "hidden dates stay reachable");
  assert.ok(html.includes("Сохранить в идеи"), "idea fallback still offered alongside dates, default copy unchanged");
  // Article-specific copy must never leak into the Activity scenario.
  assert.ok(!html.includes("Добавить в идеи"), "Article's idea CTA copy not reused for Activity");
  assert.ok(!html.includes("Оставь"), "Article headline not reused for Activity");
}

// Saved events use the same date slider as new events, with context actions.
{
  const html = render({ scenario: activityScenario, isIdea: true, inPlan: false });
  assert.ok(html.includes("Когда идём?"), "saved events use the planning headline");
  assert.ok(html.includes("Убрать из идей"), "saved state can still be removed");
  assert.ok(!html.includes("Готовы"), "old separate upsell screen is not rendered");
}

// Saved collection action follows the same full-width card pattern as the
// unsaved "Сохранить в идеи" action; remove remains a quiet text button.
{
  const html = render({
    scenario: activityScenario,
    isIdea: true,
    collectionTarget: { activityId: "test-activity" },
  });
  assert.ok(html.includes("В коллекцию"), "collection action is available");
  assert.ok(html.includes("Убрать из идей"), "removal remains available");
  assert.ok(!html.includes("rounded-full bg-surface-muted px-3 py-2"), "old chips are absent");
}

// Review regressions: lone start date must not generate arbitrary alternatives.
{
  const start = addDaysLocal(getLocalDateKey(), 5);
  const html = render({
    scenario: { kind: "quickdate", title: "Разовое событие", eventPlanDateISO: start },
    isIdea: true,
  });
  assert.ok(html.includes("В план: "), "one-day event is preselected");
  assert.ok(!html.includes("Другая дата") && !html.includes("Выберите день"), "no invented week of dates");
}

// For existing plans the initial selection must be the plan date, not the first session.
{
  const earliest = addDaysLocal(getLocalDateKey(), 2);
  const planned = addDaysLocal(getLocalDateKey(), 4);
  const html = render({
    scenario: { kind: "quickdate", title: "Повторяющееся событие", eventPlanDateOptions: [earliest, planned] },
    isIdea: true,
    inPlan: true,
    planDate: planned,
  });
  assert.ok(html.includes("Перенести: "), "existing plan has contextual update action");
  assert.ok(html.includes(`${Number(planned.slice(8))} `), "existing plan date appears in the selected confirmation");
}

// The collection slide has one way to save (the main button) and scrolls as a whole
// on short desktop viewports, keeping the footer reachable.
{
  const html = renderToStaticMarkup(<IdeaCollectionStep title="Статья"
    isIdea={false} onBack={() => {}} onApply={() => {}} />);
  assert.ok(!html.includes("сохранить активность"), "no label above the heading");
  assert.ok(html.includes('aria-label="Назад"'), "back sits next to the heading");
  assert.ok(html.includes("Куда сохранить"));
  assert.ok(html.includes("max-h-[85dvh] overflow-y-auto"));
  assert.ok(html.includes("Сохранить в идеи"));
  assert.ok(!html.includes("Без коллекции"), "no second way to save without a collection");
}

console.log("SaveToPlanModal (Article ideaOnly vs Activity regression) tests: OK");
