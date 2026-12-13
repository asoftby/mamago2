import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EventScheduleList } from "./EventScheduleList";
import type { EventScheduleItem } from "./types";

function item(id: string, startTime: string, overrides: Partial<EventScheduleItem> = {}): EventScheduleItem {
  return {
    id, startTime, date: "2026-12-09", endTime: "20:00",
    isMultiDay: false, allDay: false, recurringEnabled: true,
    recurrenceInterval: 1, recurrenceUnit: "day", recurrenceUntil: "2026-12-12",
    ...overrides,
  };
}

function render(items: EventScheduleItem[], disabled = false) {
  return renderToStaticMarkup(<EventScheduleList items={items} onChange={() => {}} disabled={disabled} />);
}

test("two same-date timed sessions render one date picker and one recurrence control", () => {
  const html = render([item("a", "12:00"), item("b", "15:00")]);
  assert.equal((html.match(/id="recurring-/g) ?? []).length, 1);
  assert.equal((html.match(/id="multiday-/g) ?? []).length, 1);
  assert.match(html, /id="start-a"[^>]*value="12:00"/);
  assert.match(html, /id="start-b"[^>]*value="15:00"/);
  assert.match(html, /Добавить сеанс/);
  assert.match(html, /aria-label="Удалить сеанс 15:00"/);
  assert.match(html, /Добавить дату/);
});

test("whole-day and multi-day schedules do not offer adding timed sessions", () => {
  const html = render([item("a", "12:00", { allDay: true }), item("b", "15:00", { isMultiDay: true, dateEnd: "2026-12-10" })]);
  assert.doesNotMatch(html, /Добавить сеанс/);
  assert.equal((html.match(/id="recurring-/g) ?? []).length, 2);
});

test("same-date sessions with different rules keep separate recurrence controls", () => {
  const html = render([item("a", "12:00"), item("b", "15:00", { recurrenceInterval: 2 })]);
  assert.equal((html.match(/id="recurring-/g) ?? []).length, 2);
});

test("duplicate start time is explicitly flagged, not presented as distinct materialized sessions", () => {
  const html = render([item("a", "12:00"), item("b", "12:00")]);
  assert.equal((html.match(/Сеансы с одинаковым началом объединяются/g) ?? []).length, 2);
  assert.match(html, /aria-invalid="true"/);
});

test("every rendered session time field is shrinkable on narrow WebKit screens", () => {
  const html = render([item("a", "12:00"), item("b", "15:00")]);
  const fields = html.match(/<input[^>]*type="time"[^>]*>/g) ?? [];
  assert.equal(fields.length, 4);
  for (const field of fields) {
    for (const token of ["w-full", "min-w-0", "max-w-full", "appearance-none", "text-left", "[&amp;::-webkit-date-and-time-value]:min-w-0"]) {
      assert.ok(field.includes(token), "missing time field width contract: " + token);
    }
  }
  assert.match(html, /min-w-0 px-3 py-4 space-y-6 sm:px-6 sm:py-6/);
});

test("individual tickets stay optional, existing links and per-date overrides render", () => {
  const html = render([item("a", "12:00"), item("b", "15:00", {
    buyUrl: "https://tickets.example/series",
    buyUrlOverrides: [{date:"2026-12-10",buyUrl:"https://tickets.example/10"}],
  })]);
  assert.match(html, /Ссылка на билет для всех повторений/);
  assert.match(html, /https:\/\/tickets.example\/series/);
  assert.match(html, /https:\/\/tickets.example\/10/);
  assert.match(html, /Использовать общую ссылку/);
  assert.match(html, /Ссылка для отдельной даты/);
  assert.doesNotMatch(html, /id="buy-url-a"/);
});
