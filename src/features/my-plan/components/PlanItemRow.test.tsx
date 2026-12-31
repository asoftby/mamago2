import { Wallet } from "@/components/icons/solar";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { PlanItemRow, planItemVisualKind } from "./PlanItemRow";
import type { PlanItemWithActivity } from "../types/event";

function item(id: string, title = `Item ${id}`): PlanItemWithActivity {
  return {
    id,
    userId: "user",
    activityId: null,
    date: "2026-09-01",
    startsAt: null,
    title,
    coverImageUrl: null,
    createdAt: new Date("2026-08-01"),
    activity: null,
  };
}

// The card type is the catalog link, not the source.
assert.equal(planItemVisualKind({ source: "CATALOG", activityId: "a1" }), "event");
assert.equal(planItemVisualKind({ source: "CATALOG", placeId: "p1" }), "event", "a place is a catalog card");
assert.equal(planItemVisualKind({ source: "CATALOG", offerId: "o1" }), "event");
assert.equal(planItemVisualKind({ source: "CATALOG", planRouteSlug: "r" }), "event");
assert.equal(planItemVisualKind({ source: "CATALOG", articleId: "ar" }), "event");
assert.equal(planItemVisualKind({ source: "MANUAL" }), "note");
assert.equal(planItemVisualKind({ source: "TELEGRAM_FORWARD" }), "note");
assert.equal(planItemVisualKind({ source: "MANUAL", activityId: "a1" }), "event", "a linked entry is a catalog card whoever made it");
assert.equal(planItemVisualKind({ source: undefined }), "note", "no link: a note");

const longTitle = "Очень длинный заголовок события для проверки двух строк";

const restingHtml = renderToStaticMarkup(
  <PlanItemRow item={item("one", longTitle)} onRemove={() => undefined} />,
);

// Без времени → «Весь день»; без ребёнка → без подписи; без напоминания → колокольчика нет.
assert.match(restingHtml, /Весь день/);
assert.doesNotMatch(restingHtml, /Вся семья/);
assert.doesNotMatch(restingHtml, /за 1 ч/);

// Карточка: иконка «Удалить» (и «Перенести», когда родитель передал onMove), без «⋮», шеврона и плашек «Заметка» / «Из mamaGo».
assert.match(restingHtml, /aria-label="Убрать «/);
assert.doesNotMatch(restingHtml, /aria-label="Перенести «/, "без onMove кнопки переноса нет");
assert.doesNotMatch(restingHtml, /aria-label="Действия: «/);
const movableHtml = renderToStaticMarkup(
  <PlanItemRow item={item("move", "Мастер-класс")} onRemove={() => undefined} onMove={() => undefined} />,
);
assert.match(movableHtml, /aria-label="Перенести «Мастер-класс»"/);
assert.doesNotMatch(restingHtml, /Из mamaGo/);
assert.doesNotMatch(restingHtml, />Заметка</);

const timedHtml = renderToStaticMarkup(
  <PlanItemRow
    item={{
      ...item("two", "Врач"),
      source: "MANUAL",
      startsAt: new Date("2026-09-01T07:30:00+03:00"),
      reminderEnabled: true,
    }}
    participantLabel="Тая"
    onRemove={() => undefined}
  />,
);
assert.match(timedHtml, /07:30/);
assert.match(timedHtml, />Тая</);
assert.match(timedHtml, /Напоминание/);
assert.doesNotMatch(timedHtml, /за 1 ч/);
assert.match(timedHtml, /aria-label="Значок: Здоровье\. Изменить"/, "ручной пункт: категория из названия, иконку можно сменить");

const telegramHtml = renderToStaticMarkup(
  <PlanItemRow item={{ ...item("telegram", "Врач"), source: "TELEGRAM_FORWARD" }} onRemove={() => undefined} />,
);
assert.doesNotMatch(telegramHtml, /Значок: .*Изменить/, "Telegram item must not offer unsaved category editing");

const rowSource = readFileSync(new URL("./PlanItemRow.tsx", import.meta.url), "utf8");
assert.doesNotMatch(rowSource, /onTouchStart=/, "mobile row must not use swipe-to-delete");
assert.doesNotMatch(rowSource, /onTouchMove=/, "mobile row must not use swipe-to-delete");
assert.doesNotMatch(rowSource, /longPressTimerRef/, "mobile row must not use long-press delete");
assert.match(rowSource, /WebkitLineClamp: 2/, "titles must render up to two lines");
assert.match(rowSource, /items-start/, "columns are top-aligned so cards of different height do not jump");

console.log("PlanItemRow redesigned record-card tests: OK");

// An event is not a generic all-day note: show the actual occurrence, venue,
// external-purchase uncertainty and action without opening the detail screen.
const eventItem: PlanItemWithActivity = {
  ...item("event"),
  activityId: "a1",
  date: "2099-12-09",
  eventPublic: true,
  eventSessionCount: 1,
  effectiveStartsAt: new Date("2099-12-09T15:00:00Z"),
  eventCta: { kind: "link", label: "Купить билет", url: "https://example.com/tickets" },
  booking: null,
  activity: {
    id: "a1", slug: "secret", title: "Секретный сеанс", type: "EVENT", coverImageUrl: null,
    ageLabel: null, eventCategory: null, priceFrom: null, priceText: null, currency: null,
    status: "PUBLISHED", owner: null, venue: null,
    place: { title: "Кинотеатр", shortAddress: "ул. Ленина, 10", formattedAddr: null, customAddress: null, city: { name: "Минск" } },
    scheduleJson: { participationMode: "external-link" },
  },
};
const eventHtml = renderToStaticMarkup(<PlanItemRow item={eventItem} onRemove={() => undefined} onMove={() => undefined} />);
assert.match(eventHtml, /18:00/);
assert.match(eventHtml, /Кинотеатр/);
assert.match(eventHtml, /г\.Минск, ул\.Ленина, 10/);
assert.match(eventHtml, /Нужно купить билет/);
assert.match(eventHtml, /Купить билет/);
assert.doesNotMatch(eventHtml, /Весь день/);
const ambiguousHtml = renderToStaticMarkup(<PlanItemRow item={{ ...eventItem, effectiveStartsAt: null, eventSessionCount: 2 }} onRemove={() => undefined} onMove={() => undefined} />);
assert.match(ambiguousHtml, /Сеанс не выбран/);
assert.match(ambiguousHtml, /Выбрать сеанс/);
assert.doesNotMatch(ambiguousHtml, /Купить билет/);
const confirmedHtml = renderToStaticMarkup(<PlanItemRow item={{ ...eventItem, externalParticipation: { kind: "ticket", activityId: "a1", confirmed: true, startsAt: eventItem.effectiveStartsAt!.toISOString() } }} onRemove={() => undefined} />);
assert.match(confirmedHtml, /Билеты куплены/);
assert.match(confirmedHtml, /Купить ещё/);
assert.doesNotMatch(confirmedHtml, /Покупка билетов не подтверждена/);

const withdrawnHtml = renderToStaticMarkup(<PlanItemRow item={{ ...eventItem, effectiveStartsAt: null, eventSessionCount: 0, externalParticipation: null }} onRemove={() => undefined} />);
assert.match(withdrawnHtml, /Сеанс недоступен/);
assert.doesNotMatch(withdrawnHtml, /Купить билет/);
assert.doesNotMatch(withdrawnHtml, /Изменить статус/);

for (const confirmed of [true, false]) {
  const started = { ...eventItem, date: "2020-12-09", startsAt: new Date("2020-12-09T15:00:00Z"),
    effectiveStartsAt: new Date("2020-12-09T15:00:00Z"),
    externalParticipation: { kind: "ticket" as const, activityId: "a1", confirmed, startsAt: "2020-12-09T15:00:00Z" } };
  const markup = renderToStaticMarkup(<PlanItemRow item={started} onRemove={() => undefined} />);
  assert.match(markup, confirmed ? /Билеты куплены/ : /Билеты не отмечены/);
  assert.doesNotMatch(markup, /Изменить статус|Купить билет|Купить ещё|Отменить отметку/);
}

const registration: PlanItemWithActivity = {
  ...eventItem, eventCta: null,
  activity: { ...eventItem.activity!, priceMode: "FREE", scheduleJson: { participationMode: "request" } },
};
const row = (entry: PlanItemWithActivity) => renderToStaticMarkup(
  <PlanItemRow item={entry} participantLabel="Степан" onRemove={() => undefined} />,
);
const missing = row(registration);
assert.match(missing, /Запись недоступна/);
assert.match(missing, /Подробнее/);
assert.doesNotMatch(missing, /Нужно записаться/);
assert.match(missing, /Степан/);
assert.ok(missing.includes(renderToStaticMarkup(<Wallet />).match(/ d="[^"]+"/)![0]), "значок кошелька у цены");
assert.match(missing, /Бесплатно/i);
for (const cta of [
  { kind: "booking", label: "Записаться" },
  { kind: "link", label: "Записаться", url: "https://example.com/signup" },
] as const) {
  const available = row({ ...registration, eventCta: cta });
  assert.match(available, /Нужно записаться/);
  assert.match(available, /Записаться/);
  assert.doesNotMatch(available, /Запись недоступна/);
}

const phoneHtml = row({ ...registration, activity: { ...registration.activity!, scheduleJson: {
  participationMode: "prebook", prebookMethod: "phone", prebookPhone: "+375 29 123 45 67",
} } });
assert.match(phoneHtml, /href="tel:\+375291234567"/);
assert.match(phoneHtml, /Записаться/);
const missingExternal = row({ ...registration, externalParticipation: {
  kind: "registration", activityId: "a1", confirmed: false, startsAt: null,
} });
assert.match(missingExternal, /Запись недоступна/);
assert.match(missingExternal, /Изменить статус/);
assert.doesNotMatch(missingExternal, /Нужно записаться/);
