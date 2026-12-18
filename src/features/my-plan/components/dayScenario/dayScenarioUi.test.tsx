import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScenarioTimeline, mergeTimeline } from "./ScenarioTimeline";
import { ScenarioParams } from "./ScenarioParams";
import { Calendar } from "@/components/ui/calendar";
import { ReplaceOptionsList, ScenarioReplaceScreen } from "./ScenarioReplaceScreen";
import { ScenarioItemPreview } from "./ScenarioItemPreview";
import { SavedDayMenu } from "./SavedDayMenu";
import { AllShown, DraftError, DraftSkeleton, EmptyResult, FewNearbyBanner } from "./ScenarioStates";
import { useDayScenarioEnabled, useDayScenarioFlag } from "../../hooks/useDayScenarioEnabled";
import type { DraftItem } from "../../lib/dayScenarioUi/model";
import { periodLabel } from "../../lib/dayScenarioUi/model";
import { landingFromOpenEvent } from "@/lib/my-plan/myPlanOpenIntent";
import { planOverlayReducer, type PlanOverlayAction, type PlanOverlayState } from "@/lib/my-plan/usePlanOverlay";

const item = (id: string, title: string, start: string, end: string, over: Partial<DraftItem> = {}): DraftItem => ({
  kind: "event", hoursUnconfirmed: false, scheduleUnconfirmed: false, activityId: id,
  card: { id, slug: id, title, coverImageUrl: null, ageLabel: "3+", categoryName: "Музей", priceFrom: 12, priceTo: null, priceText: null, currency: "BYN", address: null },
  startsAt: start, endsAt: end, pinned: false, travel: null, approximatePlace: false, far: false, ...over,
});
const museum = item("m", "Интерактивный музей", "2026-11-14T07:30:00Z", "2026-11-14T09:00:00Z");
const puppets = item("p", "Кукольный спектакль", "2026-11-14T11:00:00Z", "2026-11-14T12:10:00Z", {
  travel: { mode: "car", minutes: 15, distanceM: 6000 }, hoursUnconfirmed: true, approximatePlace: true,
});
const play = item("g", "Игровая комната", "2026-11-14T12:40:00Z", "2026-11-14T14:10:00Z", {
  travel: { mode: "walk", minutes: 9, distanceM: 700 }, scheduleUnconfirmed: true, far: true,
});

// ---- timeline: time, title, meta, legs, notes, own entries
{
  const html = renderToStaticMarkup(<ScenarioTimeline items={[museum, puppets, play]} busy={false} onOpen={() => {}} onRemove={() => {}} onReplace={() => {}} />);
  assert.ok(html.includes("10:30") && html.includes("14:00") && html.includes("15:40"), "start times in Minsk time");
  assert.ok(html.includes("Интерактивный музей") && html.includes("Музей · 3+ · 12 BYN"));
  assert.ok(html.includes("на машине · 15 мин") && html.includes("пешком · 9 мин"), "a travel leg above the point it leads to");
  assert.equal((html.match(/на машине · 15 мин/g) ?? []).length, 1, "a leg is printed once");
  assert.ok(html.includes("уточните часы работы") && html.includes("примерное место"));
  assert.ok(html.includes("время по расписанию — уточните у организатора") && html.includes("далеко — заменить?"));
  assert.equal((html.match(/>Заменить</g) ?? []).length, 3, "«Заменить» on every point");
  assert.ok(html.includes('aria-label="Убрать «Интерактивный музей»"'), "remove is labelled per point");
  assert.ok(html.includes('aria-label="План дня"'));
  assert.ok(!html.includes("disabled=\"\""), "nothing is disabled while idle");
  const busy = renderToStaticMarkup(<ScenarioTimeline items={[museum]} busy onOpen={() => {}} onRemove={() => {}} onReplace={() => {}} />);
  assert.ok(busy.includes("disabled"), "actions are locked while the engine is working");
}
{
  const own = [{ startsAt: "2026-11-14T15:30:00Z", title: "Бассейн" }, { startsAt: null, title: "Без времени" }];
  const rows = mergeTimeline([museum, play], own);
  assert.deepEqual(rows.map((r) => (r.kind === "stop" ? r.item.activityId : r.entry.title)), ["m", "g", "Бассейн"], "own timed entry sits in time order; an untimed one is left out");
  const html = renderToStaticMarkup(<ScenarioTimeline items={[museum, play]} ownEntries={own} busy={false} onOpen={() => {}} onRemove={() => {}} onReplace={() => {}} />);
  assert.ok(html.includes("Бассейн") && html.includes("уже в плане") && !html.includes("Без времени"));
}

// ---- a card opens its preview screen inside the widget (no new tab, the draft stays); the public page lives on that screen
{
  const html = renderToStaticMarkup(<ScenarioTimeline items={[museum]} busy={false} onOpen={() => {}} onRemove={() => {}} onReplace={() => {}} />);
  assert.ok(html.includes('aria-label="Подробнее о «Интерактивный музей»"') && html.includes(">Подробнее<"), "«Подробнее» is a button that opens the preview");
  assert.ok(!html.includes("<a ") && !html.includes("target="), "no links out of the draft");
  const busy = renderToStaticMarkup(<ScenarioTimeline items={[museum]} busy onOpen={() => {}} onRemove={() => {}} onReplace={() => {}} />);
  assert.match(busy, /<button[^>]*disabled[^>]*aria-label="Подробнее о «Интерактивный музей»"|<button[^>]*aria-label="Подробнее о «Интерактивный музей»"[^>]*disabled/, "a preview is not opened while the draft is being rebuilt");
}
{
  const html = renderToStaticMarkup(<ReplaceOptionsList options={[{ fresh: puppets, items: [puppets] }]} onOpen={() => {}} onPick={() => {}} />);
  assert.ok(html.includes("Кукольный спектакль") && html.includes("Музей · 3+ · 12 BYN"));
  assert.ok(html.includes('aria-label="Посмотреть «Кукольный спектакль»"'), "a row opens the preview of the alternative");
  assert.ok(html.includes('aria-label="Выбрать «Кукольный спектакль»"'), "choosing is a separate button next to the row");
  assert.ok(!html.includes("<a ") && !html.includes("target="), "no new tab from the list");
}
{
  const target = museum;
  const options = [{ fresh: puppets, items: [puppets] }];
  const screen = renderToStaticMarkup(<ScenarioReplaceScreen target={target} options={options} loading={false} onBack={() => {}} onOpen={() => {}} onPick={() => {}} />);
  assert.ok(screen.includes("Чем заменить?") && screen.includes("Вместо «Интерактивный музей», около 10:30") && screen.includes("День"), "a screen with a way back, not a modal");
  assert.ok(!screen.includes('role="dialog"'), "not a dialog");
  const loading = renderToStaticMarkup(<ScenarioReplaceScreen target={target} options={null} loading onBack={() => {}} onOpen={() => {}} onPick={() => {}} />);
  assert.ok(loading.includes('aria-busy="true"'));
  const none = renderToStaticMarkup(<ScenarioReplaceScreen target={target} options={[]} loading={false} onBack={() => {}} onOpen={() => {}} onPick={() => {}} />);
  assert.ok(none.includes("Подходящих замен на это время нет"));
}

// ---- preview screen: what is already in the draft; "view" replaces/removes, "pick" takes the alternative
{
  const detailed = item("m2", "Музей науки", "2026-11-14T07:30:00Z", "2026-11-14T09:00:00Z", {
    card: { id: "m2", slug: "muzej-nauki", title: "Музей науки", coverImageUrl: "https://img.example/c.jpg", ageLabel: "6+", categoryName: "Музей", priceFrom: 12, priceTo: null, priceText: null, currency: "BYN", address: "ул. Мястровская 8", citySlug: "minsk" },
    scheduleUnconfirmed: true,
  });
  const view = renderToStaticMarkup(<ScenarioItemPreview item={detailed} city="minsk" back="День" onBack={() => {}} onReplace={() => {}} onRemove={() => {}} />);
  assert.ok(view.includes("Музей науки") && view.includes("6+") && view.includes("https://img.example/c.jpg"), "title, age, cover");
  assert.ok(view.includes("Суббота, 14 ноября · 10:30–12:00"), "day and time range in Minsk time");
  assert.ok(view.includes("ул. Мястровская 8") && view.includes("Музей · 12 BYN"), "address, category and price");
  assert.ok(view.includes("время по расписанию — уточните у организатора"), "what to double-check");
  assert.ok(view.includes('href="/minsk/events/muzej-nauki"') && view.includes('target="_blank"') && view.includes("откроется в новой вкладке"), "the public page is a new tab, the draft stays");
  assert.ok(view.includes(">Заменить<") && view.includes('aria-label="Убрать из дня"') && !view.includes("Выбрать это"), "view actions");
  const pick = renderToStaticMarkup(<ScenarioItemPreview item={detailed} city="minsk" back="Замена" onBack={() => {}} onPick={() => {}} />);
  assert.ok(pick.includes("Выбрать это") && !pick.includes(">Заменить<") && pick.includes("Замена"), "pick action only");
  const place = renderToStaticMarkup(<ScenarioItemPreview item={item("pl", "Игровая комната", "2026-11-14T12:40:00Z", "2026-11-14T14:10:00Z", { kind: "place" })} city="minsk" back="День" onBack={() => {}} onReplace={() => {}} />);
  assert.ok(place.includes("Место") && place.includes("Страница места") && place.includes('href="/minsk/places/pl"'), "a place links to its own page");
  const noCity = renderToStaticMarkup(<ScenarioItemPreview item={detailed} back="День" onBack={() => {}} onReplace={() => {}} />);
  assert.ok(noCity.includes('href="/minsk/events/muzej-nauki"'), "the item's own city is enough");
}

// ---- the saved day: the ⋯ menu at the day heading (no banner above it)
{
  const pair = { date: "2026-11-15", count: 2, direction: "next" as const };
  const weekend = renderToStaticMarkup(<SavedDayMenu date="2026-11-14" count={3} pair={pair} onOpenDate={() => {}} onEdit={() => {}} />);
  assert.ok(weekend.includes('aria-label="Действия с днём: День от mamaGo · 3 места"'), "one ⋯ button, labelled with what the day is");
  assert.ok(!weekend.includes("Выходные от mamaGo") && !weekend.includes("Удалить"), "the menu is closed until opened, and there is no banner text");
  const src = readFileSync("src/features/my-plan/components/dayScenario/SavedDayMenu.tsx", "utf8");
  for (const text of ["Изменить день", "Удалить день от mamaGo", "Удалить весь период", "pairLinkLabel(pair)"]) assert.ok(src.includes(text), text);
  assert.ok(/\{pair \? \(\s*<button[^>]*\n[^]*?Удалить весь период/.test(src), "«Удалить весь период» only for a weekend pair");
  assert.ok(!readFileSync("src/features/my-plan/components/PlanMainContent.tsx", "utf8").includes("SavedDayBanner"), "the banner is gone");
  assert.match(readFileSync("src/features/my-plan/components/PlanMainContent.tsx", "utf8"), /\{savedDayMenu \? renderDayHeading\(compact\) : null\}\s*<p\s+role="status"/, "a past day emptied by a person filter still shows the heading with its menu");
}

// ---- a guest over the allowance is sent to sign in; elsewhere the error panels are unchanged
{
  const withAuth = renderToStaticMarkup(<DraftError kind="requires_auth" onRetry={() => {}} authHref="/login?redirectTo=%2Fminsk" />);
  assert.ok(withAuth.includes("Нужен вход") && withAuth.includes('href="/login?redirectTo=%2Fminsk"') && withAuth.includes("Войти или зарегистрироваться"), "the way on is signing in");
  assert.ok(!withAuth.includes("Повторить"), "retrying cannot help");
  assert.ok(!renderToStaticMarkup(<DraftError kind="requires_auth" onRetry={() => {}} />).includes("<a "), "no link without a target");
  assert.ok(renderToStaticMarkup(<DraftError kind="failed" onRetry={() => {}} authHref="/login" />).includes("Повторить"), "other errors still retry");
}

// ---- guest params: two questions, pressed state, a day picker only for «Другой день»
{
  const base = { onWhen: () => {}, otherIso: null, onOtherIso: () => {}, endIso: null, onEndIso: () => {}, todayIso: "2026-11-08", onToggleAge: () => {}, ageStatus: "ready" as const, onRetryAges: () => {}, ageOptions: [{ value: "3-5", label: "3–5 лет", order: 3, active: true }, { value: "7-9", label: "7–9 лет", order: 5, active: true }, { value: "18+", label: "18+", order: 10, active: true }] };
  const html = renderToStaticMarkup(<ScenarioParams {...base} when="weekend" ageKeys={["3-5", "7-9"]} />);
  for (const label of ["Когда?", "Сегодня", "Завтра", "На выходных", "Для кого?", "3–5 лет", "7–9 лет", "#nokids 18+", "Можно выбрать несколько"]) assert.ok(html.includes(label), label);
  // 2026-11-08 is a Sunday: «На выходных» is the next Saturday and Sunday (14–15 Nov).
  const pressed = (markup: string) => markup.match(/<button[^>]*aria-pressed="true"[^>]*>/g) ?? [];
  const pressedIso = (markup: string) => pressed(markup).map((b) => b.match(/data-iso="([^"]+)"/)?.[1]).filter(Boolean);
  assert.deepEqual(pressedIso(html), ["2026-11-14", "2026-11-15"], "the date strip highlights the weekend days");
  assert.equal(pressed(html).length, 2 + 1 + 2, "two strip days, the «На выходных» chip and two ages");
  assert.equal((html.match(/data-iso="/g) ?? []).length, 30, "the strip covers the 30-day horizon");
  assert.ok(html.includes("14–15 ноября"));
  assert.ok(!html.includes('aria-label="Следующий месяц"') && !html.includes("Выбрать даты"), "no month calendar and no «Выбрать даты» tile");
  const mixed = renderToStaticMarkup(<ScenarioParams {...base} when="weekend" ageKeys={["3-5", "18+"]} />);
  assert.equal(pressed(mixed).length, 5);
  assert.ok(mixed.includes("только для взрослых не входят"));
  assert.ok(!html.includes('type="date"'));
  const other = renderToStaticMarkup(<ScenarioParams {...base} when="other" otherIso="2026-11-09" endIso="2026-11-15" ageKeys={[]} />);
  assert.ok(!other.includes('type="date"'), "no native date fields");
  assert.equal(pressedIso(other).length, 7, "a custom period is highlighted on the strip");
  assert.equal(pressed(other).length, 7, "no quick chip matches a custom period");
  const todayPick = renderToStaticMarkup(<ScenarioParams {...base} when="other" otherIso="2026-11-08" endIso="2026-11-08" ageKeys={[]} />);
  assert.match(todayPick, /<button[^>]*aria-pressed="true"[^>]*>Сегодня<\/button>/, "a single day equal to today lights the «Сегодня» chip");
  assert.doesNotMatch(html, /<button[^>]*aria-pressed="true"[^>]*>Сегодня<\/button>/);
  assert.ok(other.includes("9–15 ноября"), "shows the selected period instead of a day count");
  assert.ok(!other.includes("Выбрано дней"));
  assert.ok(!other.includes("Выберите первый день периода") && !other.includes("Выберите последний день"), "no period hint under the strip");
  assert.equal(periodLabel("2026-12-18", "2026-12-18"), "18 декабря");
  assert.equal(periodLabel("2026-12-18", "2026-12-20"), "18–20 декабря");
  assert.equal(periodLabel("2026-11-30", "2026-12-02"), "30 ноября – 2 декабря");
  assert.equal(periodLabel("2026-12-30", "2027-01-02"), "30 декабря 2026 – 2 января 2027");
  const calendar = renderToStaticMarkup(<Calendar defaultMonth={new Date(2026, 11, 1)} disablePast={false} dateBounds={{ from: "2026-12-04", to: "2026-12-10" }} />);
  const button = (n: number) => calendar.match(new RegExp(`<button[^>]*><span>${n}</span></button>`))?.[0] ?? "";
  assert.ok(button(3).includes('disabled=""') && button(11).includes('disabled=""'), "dates outside bounds are disabled");
  assert.ok(button(4) && !button(4).includes('disabled=""') && button(10) && !button(10).includes('disabled=""'), "bounds are inclusive");
  assert.match(calendar, /<button[^>]*disabled=""[^>]*aria-label="Следующий месяц"/, "navigation cannot leave the allowed month");
  const unrestricted = renderToStaticMarkup(<Calendar defaultMonth={new Date(2026, 11, 1)} disablePast={false} />);
  assert.ok(!unrestricted.includes('disabled=""'), "existing calendar consumers remain unrestricted without dateBounds");
  assert.ok(renderToStaticMarkup(<ScenarioParams {...base} when="today" ageStatus="error" ageKeys={[]} />).includes("Не удалось загрузить возрастные группы"));
  assert.ok(!renderToStaticMarkup(<ScenarioParams {...base} when="other" showAges={false} ageKeys={[]} />).includes("Для кого?"));

}

// ---- states
{
  assert.ok(renderToStaticMarkup(<FewNearbyBanner onSwitchToCar={() => {}} />).includes("Рядом мало вариантов"));
  assert.ok(renderToStaticMarkup(<FewNearbyBanner onSwitchToCar={() => {}} />).includes("На машине"));
  const walking = renderToStaticMarkup(<EmptyResult walking onSwitchToCar={() => {}} onChangeParams={() => {}} changeLabel="Изменить параметры" />);
  assert.ok(walking.includes("На этот день ничего не нашли") && walking.includes("Подобрать на машине") && walking.includes("Изменить параметры"));
  const driving = renderToStaticMarkup(<EmptyResult walking={false} onSwitchToCar={() => {}} onChangeParams={() => {}} changeLabel="Назад в план" />);
  assert.ok(!driving.includes("Подобрать на машине") && driving.includes("Назад в план"), "no car hint when already driving");
  assert.ok(renderToStaticMarkup(<DraftError kind="failed" onRetry={() => {}} />).includes("Повторить"));
  assert.ok(renderToStaticMarkup(<DraftError kind="rate_limited" onRetry={() => {}} />).includes("Подождите минуту"));
  assert.ok(!renderToStaticMarkup(<DraftError kind="unavailable" onRetry={() => {}} />).includes("Повторить"), "nothing to retry when the feature is off");
  assert.ok(renderToStaticMarkup(<DraftSkeleton />).includes('aria-busy="true"'));
  const allShown = renderToStaticMarkup(<AllShown onRestart={() => {}} />);
  assert.ok(allShown.includes("Мы показали всё, что подходит") && allShown.includes("Показать заново"), "the explicit «nothing new» state");
}

// ---- flag off (and until answered): the entries draw nothing
{
  function Probe() {
    return <span>{useDayScenarioEnabled() ? "on" : "off"}</span>;
  }
  assert.equal(renderToStaticMarkup(<Probe />), "<span>off</span>", "off until the config answers");
  function FlagProbe() {
    const flag = useDayScenarioFlag();
    return <span>{flag === null ? "unknown" : String(flag)}</span>;
  }
  assert.equal(renderToStaticMarkup(<FlagProbe />), "<span>unknown</span>", "the raw flag is «unknown», not «off», until the config answers");
}

// ---- open My Plan on the day scenario: the overlay state carries the landing screen
{
  let state: PlanOverlayState = { isOpen: false, landing: null };
  const step = (action: PlanOverlayAction) => (state = planOverlayReducer(state, action));
  assert.deepEqual(step({ type: "open" }), { isOpen: true, landing: null }, "a plain open lands on the plan");
  assert.deepEqual(step({ type: "close" }), { isOpen: false, landing: null });
  assert.deepEqual(step({ type: "open", landing: "dayScenario" }), { isOpen: true, landing: "dayScenario" });
  assert.equal(step({ type: "clearLanding" }).landing, null, "leaving the screen clears it");
  assert.equal(state.isOpen, true, "...but the plan stays open");
  step({ type: "open", landing: "dayScenario" });
  assert.deepEqual(step({ type: "close" }), { isOpen: false, landing: null }, "closing forgets the landing: it never hijacks a later open");
  assert.deepEqual(step({ type: "toggle" }), { isOpen: true, landing: null });
  const idle: PlanOverlayState = { isOpen: true, landing: null };
  assert.equal(planOverlayReducer(idle, { type: "clearLanding" }), idle, "nothing to clear: same state object, no re-render");

  assert.equal(landingFromOpenEvent(new CustomEvent("x", { detail: { landing: "dayScenario" } })), "dayScenario");
  assert.equal(landingFromOpenEvent(new CustomEvent("x", { detail: { landing: "other" } })), null, "unknown screens are ignored");
  assert.equal(landingFromOpenEvent(new Event("x")), null, "a plain open event has no landing");
}

// ---- contracts: with the flag off the old screens are untouched
{
  const main = readFileSync("src/features/my-plan/components/PlanMainContent.tsx", "utf8");
  assert.match(main, /if \(dayScenarioEnabled\) \{\s*openNestedScreen\("dayScenario"\);\s*return;\s*\}\s*openNestedScreen\("picks"\);/, "flag off: the button opens the old picks screen");
  assert.match(main, /dayScenarioEnabled \? entryLabel\(dayItems\.length > 0\) : "Подобрать, куда сходить"/, "flag off: the old button label");
  assert.match(main, /<PlanPicksScreen/, "the old picks screen is still rendered");
  const panel = readFileSync("src/features/my-plan/components/MyPlanPanelContent.tsx", "utf8");
  assert.match(panel, /if \(!isAuthenticated && dayScenarioEnabled\)/, "guests get the new screen only with the flag on");
  assert.ok(!panel.includes("GuestMyPlanPanel") && !panel.includes("migrateGuestMyPlanAfterAuth"), "the old guest panel and its migration are gone");
  for (const gone of ["src/app/api/plan/generate/route.ts", "src/app/api/plan/guest-draft/route.ts", "src/features/my-plan/components/GuestMyPlanPanel.tsx", "src/lib/my-plan/guestMyPlanDraftStorage.ts", "src/lib/my-plan/migrateGuestMyPlanAfterAuth.ts", "src/server/services/guestPlanAvailability.ts"]) {
    assert.equal(existsSync(gone), false, `${gone} is removed: one implementation of day picking is left`);
  }
  assert.match(panel, /redirectTo: appendMyPlanOpenToHref\(pathname \|\| "\/"\)/, "the fallback sign-in returns to the page the guest was on");
  assert.doesNotMatch(panel, /Подбор дня сейчас недоступен/, "with the flag off a guest is not shown a dead end");
  assert.match(panel, /Не сейчас/, "with the flag off a guest can sign in or close the panel");
  assert.match(panel, /authMeLoading \|\| \(!isAuthenticated && dayScenarioFlag === null\)/, "a guest sees the loader, not the flag-off screen, until the flag is known");
  const shell = readFileSync("src/components/city/CityDiscoveryShell.tsx", "utf8");
  assert.doesNotMatch(shell, /KudaDayScenarioEntry/, "«Куда пойти» does not duplicate the day scenario entry");
  const screen = readFileSync("src/features/my-plan/components/dayScenario/DayScenarioScreen.tsx", "utf8");
  assert.match(screen, /<button type="button" disabled=\{!canGuestSave\} aria-describedby="scenario-save-hint" onClick=\{saveAsGuest\}/, "a guest saves through sign-in");
  assert.match(screen, /useDayScenarioSave\(\)/);
  assert.match(screen, /const canSave = !isGuest && Boolean\(activeDate\).*?!api\.pending && !saving;/, "a member saves a shown, non-empty, settled draft");
  assert.match(screen, /for \(const date of dates\) requestPlanRefetchForDate\(date\);[\s\S]{0,180}onBack\(\)/, "after a save the plan refetches the day and the widget goes back to it");
  assert.match(screen, /\{current \? \(\s*<div aria-busy/, "the action row is shown for any draft, also an emptied one (undo stays reachable)");
  assert.match(screen, /api\.goBack\(activeDate\)/);
  assert.match(screen, /disabled=\{loading \|\| api\.pending \|\| saving \|\| exhausted\}[^>]*onClick=\{\(\) => activeDate && api\.another\(activeDate\)\}/, "«Другой вариант» is off while nothing new is left");
  assert.match(screen, /exhausted \? <AllShown/, "the «Мы показали всё» state is shown");
  assert.match(screen, /inert=\{views\.length > 0\}/, "the draft is inert under the stack");
  assert.match(screen, /<ScenarioReplaceScreen/, "«Чем заменить?» is a stack screen");
  assert.match(screen, /if \(staleStack\) closeStack\(\)/, "the stack closes when its point left the draft");
  assert.ok(!screen.includes("SaveFlowContainer") && !screen.includes("ScenarioReplaceSheet"), "no modal on top of the widget");
  assert.match(main, /<DayScenarioScreen[\s\S]*?city=\{city\}/, "the member screen gets the page's city");
  assert.match(main, /const savedDay = dayScenarioEnabled \? savedDays\[selectedDate\] : undefined;/, "the banner exists only with the flag on");
  assert.match(main, /\{audienceLabel\}\s*<\/span>\s*\{savedDayMenu\}/, "the day menu sits in the day heading, in both layouts (one heading renderer)");
  assert.match(readFileSync("src/features/my-plan/components/dayScenario/DayScenarioScreen.tsx", "utf8"), /saver\.save\(dates\.length > 1 \? preparedDays : \[\{ date: activeDate, items, keep: api\.kept \}\]\)/, "a save carries the saved points the draft could not hold");
  assert.match(main, /seed=\{editSeed\}/, "«Изменить день» opens the screen with the saved points");
  assert.match(main, /setEditSeed\(null\);\s*setScreen\("plan"\);/, "the seed is dropped when the screen closes, so a normal open is a fresh build");
  assert.match(main, /!editSeed \|\| !editSeed\.some\(/, "the day's own saved entries are not shown twice as «уже в плане»");
  const ribbon = readFileSync("src/features/my-plan/components/v3/PlanDayRibbon.tsx", "utf8");
  assert.match(ribbon, /usePlanScenarioDays\(\{ from, to \}\)/, "the ribbon reads saved days from the cached chunks");
  assert.match(ribbon, /✦/, "a ✦ on days saved as «от mamaGo»");
  assert.match(ribbon, /sr-only">день от mamaGo/, "and the day says so to a screen reader");
  assert.match(main, /<DayScenarioScreen[\s\S]*?initialPersonaIds=\{selectedPersonaIds\}/, "«С кем идём?» starts from the page's «Для кого?»");
  assert.match(panel, /<DayScenarioScreen audience="guest" city=\{city\}/, "the guest screen gets the page's city");
}

console.log("dayScenario UI tests passed");
