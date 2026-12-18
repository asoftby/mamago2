import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { HomeEventsQuickChips } from "./HomeSectionQuickChips";

test("home event chips link to date-filtered catalog, not to local carousel toggles", () => {
  const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={router as never}><HomeEventsQuickChips citySlug="minsk" /></AppRouterContext.Provider>);
  assert.match(html, /\bh-11\b/);
  assert.match(html, /\bpx-5\b/);
  assert.doesNotMatch(html, /\bmin-h-10\b/);
  assert.match(html, /Сегодня/);
  assert.match(html, /Завтра/);
  assert.match(html, /На выходных/);
  assert.match(html, /events\/today/);
  assert.match(html, /events\/tomorrow/);
  assert.match(html, /events\/weekend/);
  assert.match(html, /\/minsk\/events/);
});

test("home event chips lead with the active holiday chip linking to the occasion filter", async () => {
  const { ActiveOccasionsProvider } = await import("@/components/discovery/FestiveOccasion");
  const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={router as never}>
    <ActiveOccasionsProvider occasions={[{ slug: "new-year", name: "Новый год" }]}>
      <HomeEventsQuickChips citySlug="minsk" blockedLandings={["today"]} />
    </ActiveOccasionsProvider>
  </AppRouterContext.Provider>);
  assert.match(html, /mg-festive-chip/);
  assert.match(html, /href="\/minsk\/events\?preset=today"/);
  assert.match(html, /\/minsk\/events\/new-year/);
  assert.ok(html.indexOf("Новый год") < html.indexOf("Сегодня"));
  assert.match(html, /whitespace-nowrap/);
});
