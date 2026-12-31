import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { ArticleInfoCard } from "./ArticleStructuredInfoBlocks";

const price = (data: NonNullable<ComponentProps<typeof ArticleInfoCard>["price"]>) => <ArticleInfoCard price={data} />;
const hours = (data: NonNullable<ComponentProps<typeof ArticleInfoCard>["openingHours"]>, now?: Date) => <ArticleInfoCard openingHours={data} now={now} />;

{
  const html = renderToStaticMarkup(<ArticleInfoCard contacts={{ address: "ул. Примерная, 1", phones: [{ value: "+375291112233" }], email: "hi@example.by", website: "https://example.by", socials: [{ kind: "telegram", url: "https://t.me/example" }] }} />);
  assert.match(html, /tel:\+375291112233/);
  assert.match(html, /mailto:hi@example.by/);
  assert.match(html, /href="https:\/\/example.by"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noreferrer"/);
}

{
  const html = renderToStaticMarkup(price({ mode: "RANGE", currency: "BYN", min: 10, max: 20, items: [{ id: "a", label: "Детский", price: "10", unit: "BYN" }, { id: "b", label: "Взрослый", price: "20", unit: "BYN" }], note: "Билеты онлайн" }));
  assert.ok(html.indexOf("Детский") < html.indexOf("Взрослый"), "price item ordering is preserved");
  assert.match(renderToStaticMarkup(price({ mode: "FREE", currency: "BYN", min: 0, max: 0, items: [], note: "" })), /Бесплатно/);
  assert.match(renderToStaticMarkup(price({ mode: "EXACT", currency: "BYN", min: 15, max: 15, items: [], note: "" })), /15/);
  assert.match(renderToStaticMarkup(price({ mode: "FROM", currency: "BYN", min: 15, max: null, items: [], note: "" })), /от 15/);
  assert.match(renderToStaticMarkup(price({ mode: "RANGE", currency: "BYN", min: 10, max: 20, items: [], note: "" })), /10.*20/);
  assert.equal(renderToStaticMarkup(price({ mode: "NONE", currency: "BYN", min: null, max: null, items: [], note: "" })), "");
  assert.equal(renderToStaticMarkup(price({ mode: "UNKNOWN", currency: "BYN", min: null, max: null, items: [], note: "" })), "");

  // BYN currency must render as the project's Belarusian ruble icon, never
  // the literal "BYN" text — for both price items and the summary line.
  const itemHtml = renderToStaticMarkup(price({ mode: "NONE", currency: "BYN", min: null, max: null, items: [{ id: "a", label: "Билет", price: "15", unit: "BYN" }], note: "" }));
  assert.doesNotMatch(itemHtml, /\bBYN\b/);
  assert.match(itemHtml, /aria-label="бел\. руб\."/);

  const summaryHtml = renderToStaticMarkup(price({ mode: "EXACT", currency: "BYN", min: 15, max: 15, items: [], note: "" }));
  assert.doesNotMatch(summaryHtml, /\bBYN\b/);
  assert.match(summaryHtml, /aria-label="бел\. руб\."/);
}

{
  const html = renderToStaticMarkup(hours({ mode: "WEEKLY", timezone: "Europe/Minsk", rules: [{ dayOfWeek: "MON", isOpen: true, allDay: false, intervals: [{ startTime: "10:00", endTime: "14:00" }, { startTime: "15:00", endTime: "20:00" }] }, { dayOfWeek: "SUN", isOpen: false, allDay: false, intervals: [] }], exceptions: [{ date: "2028-02-29", isClosed: true, allDay: false, intervals: [] }] }));
  assert.match(html, />10:00–14:00<\/span><span[^>]*>15:00–20:00</);
  assert.match(html, /29 февраля/);
  assert.equal(renderToStaticMarkup(hours({ mode: "WEEKLY", timezone: "Europe\/Minsk", rules: [], exceptions: [] })), "");

  // Weekly schedule must render collapsed by default: the status banner is
  // always visible, the toggle starts closed (aria-expanded="false"), and
  // the day-list panel carries the `hidden` attribute so it is out of the
  // accessibility tree and not visually shown until expanded.
  assert.match(html, /aria-expanded="false"/);
  const panelMatch = html.match(/<div id="([^"]+)" hidden="">([\s\S]*)<\/div><\/div><\/div><\/div><\/section>$/);
  assert.ok(panelMatch, "collapsed schedule panel must carry the hidden attribute");
  assert.match(panelMatch![2], /Понедельник/, "weekly rows still render inside the (hidden) panel");
  assert.match(html, /aria-controls="([^"]+)"/);
  const controlsId = html.match(/aria-controls="([^"]+)"/)![1];
  assert.equal(controlsId, panelMatch![1], "toggle button must reference the panel it controls");
  assert.match(html, /Показать расписание на неделю/);
}

{
  // Merged card: all three sections render inside one card.
  const html = renderToStaticMarkup(
    <ArticleInfoCard
      contacts={{ address: "ул. Примерная, 1", phones: [{ value: "+375291112233" }], socials: [], coordinates: { latitude: 53.9, longitude: 27.5 } }}
      price={{ mode: "FROM", currency: "BYN", min: 10, max: null, items: [], note: "" }}
      openingHours={{ mode: "WEEKLY", timezone: "Europe/Minsk", rules: [{ dayOfWeek: "MON", isOpen: true, allDay: true, intervals: [] }], exceptions: [] }}
    />,
  );
  assert.match(html, /Режим работы/);
  assert.match(html, /Стоимость/);
  assert.match(html, /ул\.Примерная, 1/);
  assert.match(html, /tel:\+375291112233/);
  assert.match(html, /Понедельник/);
  assert.match(html, /Открыто сейчас|Закрыто сейчас/);
}

{
  // Missing openingHours: the price column takes the full card, no hours column.
  const html = renderToStaticMarkup(
    <ArticleInfoCard
      contacts={{ address: "Минск", phones: [], socials: [] }}
      price={{ mode: "EXACT", currency: "BYN", min: 45, max: 45, items: [], note: "" }}
    />,
  );
  assert.doesNotMatch(html, /Режим работы/);
  assert.match(html, /Стоимость/);
  // No coordinates on record — "Как добраться" still shows, resolving the
  // free-text address via a Google Maps search query instead of coordinates.
  assert.match(html, /Как добраться/);
  assert.match(html, /maps\/search\/\?api=1&amp;query=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA/);
}

{
  // Missing price: the hours column takes the full card, no price column.
  const html = renderToStaticMarkup(
    <ArticleInfoCard
      contacts={{ phones: [], socials: [] }}
      openingHours={{ mode: "ALWAYS_OPEN", timezone: "Europe/Minsk", rules: [], exceptions: [] }}
    />,
  );
  assert.match(html, /Режим работы/);
  assert.doesNotMatch(html, /Стоимость/);
  assert.match(html, /Круглосуточно/);
}

{
  // Nothing to show at all: renders nothing, same contract as the individual blocks.
  assert.equal(
    renderToStaticMarkup(
      <ArticleInfoCard
        contacts={{ phones: [], socials: [] }}
        price={{ mode: "NONE", currency: "BYN", min: null, max: null, items: [], note: "" }}
        openingHours={{ mode: "WEEKLY", timezone: "Europe/Minsk", rules: [], exceptions: [] }}
      />,
    ),
    "",
  );
}

{
  const html = renderToStaticMarkup(<ArticleInfoCard data={{
    locations: [
      { id: "one", label: "Главный офис", address: "проспект Дзержинского, 115", coordinates: { latitude: 53.85, longitude: 27.47 } },
      { id: "two", address: "ул. Ложинская, 23", mapUrl: "https://maps.example/second" },
    ],
    phones: [],
    socials: [],
    openingHours: { mode: "WEEKLY", timezone: "Europe/Minsk", rules: [{ dayOfWeek: "MON", isOpen: true, allDay: false, intervals: [{ startTime: "10:00", endTime: "20:00" }] }], exceptions: [] },
  }} />);
  assert.match(html, /Адреса/);
  assert.match(html, /Главный офис/);
  assert.match(html, /проспект Дзержинского, 115/);
  assert.match(html, /ул\.Ложинская, 23/);
  assert.equal((html.match(/Как добраться/g) ?? []).length, 2);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /hidden=""/);
}

assert.equal(renderToStaticMarkup(<ArticleInfoCard data={{ locations: [], phones: [], socials: [] }} />), "");

console.log("ArticleStructuredInfoBlocks.test.tsx: OK");

{
  const data = {
    mode: "WEEKLY" as const, timezone: "Europe/Minsk",
    rules: [{ dayOfWeek: "SUN" as const, isOpen: true, allDay: false, intervals: [{ startTime: "18:00", endTime: "02:00" }] }],
    exceptions: [],
  };
  const now = new Date("2026-08-30T22:00:00Z");
  const html = renderToStaticMarkup(hours(data, now));
  assert.match(html, /Открыто сейчас/);
  assert.match(html, /до 02:00/);
  assert.match(html, /Понедельник[\s\S]*?00:00–02:00/);
  assert.match(html, /Воскресенье[\s\S]*?18:00–00:00/);
  const closed = renderToStaticMarkup(hours({ ...data, exceptions: [{ date: "2026-08-31", isClosed: true, allDay: false, intervals: [] }] }, now));
  assert.match(closed, /Закрыто сейчас/);
  assert.match(closed, /Понедельник[\s\S]*?выходной/);
  // A one-off exception later this week must not rewrite the undated weekday row.
  const later = renderToStaticMarkup(hours({ ...data, exceptions: [{ date: "2026-09-06", isClosed: true, allDay: false, intervals: [] }] }, now));
  assert.match(later, /Воскресенье[\s\S]*?18:00–00:00/);
}

{
  // Лишние ссылки уходят под «три точки».
  const socials = (["instagram", "telegram", "vk", "tiktok", "youtube", "other"] as const)
    .map((kind) => ({ kind, url: `https://example.com/${kind}` }));
  const html = renderToStaticMarkup(<ArticleInfoCard data={{ locations: [], phones: [], website: "https://example.com", socials }} />);
  assert.equal((html.match(/<a /g) ?? []).length, 4);
  assert.match(html, /aria-label="Ещё ссылки: 3"/);
}
