import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { EventLanding } from "@/lib/discovery/eventLandings";
import { EventQuickFilters } from "./EventQuickFilters";

function renderFilters(path: string, guest: boolean, query = "", blockedLandings?: readonly EventLanding[]) {
  const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={path}>
        <SearchParamsContext.Provider value={new URLSearchParams(query)}>
          <EventQuickFilters city="minsk" guest={guest} blockedLandings={blockedLandings} activeOccasions={[{ slug: "new-year", name: "Новый год" }]} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

test("guest chips render crawlable city paths with the existing festive chip first", () => {
  const html = renderFilters("/minsk/events", true);
  assert.match(html, /href="\/minsk\/events\/new-year"/);
  assert.match(html, /href="\/minsk\/events\/today"/);
  assert.match(html, /href="\/minsk\/events\/tomorrow"/);
  assert.match(html, /href="\/minsk\/events\/weekend"/);
  assert.ok(html.indexOf("Новый год") < html.indexOf("Сегодня"));
});

test("direct render, reload and returning to a landing reflect the URL before client effects", () => {
  const direct = renderFilters("/minsk/events/today", true, "age=3-5");
  assert.match(direct, /aria-label="Сбросить фильтр «Сегодня»"[^>]*href="\/minsk\/events\?age=3-5"/);
  const next = renderFilters("/minsk/events/tomorrow", true, "age=3-5");
  assert.match(next, /aria-label="Сбросить фильтр «Завтра»"/);
  assert.equal(renderFilters("/minsk/events/today", true, "age=3-5"), direct);
});

test("signed-in users see the existing filter controls and URL-selected state", () => {
  const guest = renderFilters("/minsk/events/new-year", true);
  const signedIn = renderFilters("/minsk/events/new-year", false);
  assert.match(guest, /aria-label="Сбросить фильтр «Новый год»"/);
  assert.match(signedIn, /<button[^>]*aria-pressed="true"[^>]*>.*Новый год/);
  assert.doesNotMatch(signedIn, /href="\/minsk\/events\//);
  assert.match(signedIn, /Для кого/);
});


test("guest chips link to query filters when an event claims a landing URL", () => {
  const html = renderFilters("/minsk/events", true, "age=3-5", ["today", "new-year"]);
  assert.match(html, /href="\/minsk\/events\?age=3-5&amp;occasion=new-year"/);
  assert.match(html, /href="\/minsk\/events\?age=3-5&amp;preset=today"/);
  assert.match(html, /href="\/minsk\/events\/tomorrow\?age=3-5"/);
});
