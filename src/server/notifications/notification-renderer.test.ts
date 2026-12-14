import assert from "node:assert/strict";
import { buildScenarioTemplatePayloadCore } from "./template-payload-core";
import { buildDigestTelegramRows } from "./plan-digest-telegram-core";
import type { PlanTomorrowDigestContext } from "@/lib/notifications/domainContracts";

import { formatDigestAddress, renderNotificationContentCore } from "./notification-renderer-core";

{
  const rendered = renderNotificationContentCore("PLAN_EVENT_2H_BEFORE", {
    planItemId: "plan_1",
    activityId: "activity_1",
    eventTitle: "Мастер-класс по рисованию",
    startsAt: new Date("2026-04-24T15:00:00+03:00"),
    placeName: "Арт-студия",
    cityName: "Минск",
  });

  assert.equal(rendered.title, "Скоро в плане");
  assert.equal(
    rendered.body,
    "В 15:00: Мастер-класс по рисованию",
  );
  assert.equal(rendered.ctaLabel, "Открыть план");
  assert.equal(rendered.ctaUrl, "/me/plan?date=2026-04-24&focus=plan_1");
}

{
  const rendered = renderNotificationContentCore("PLAN_EVENT_2H_BEFORE", {
    planItemId: "plan_dst",
    eventTitle: "DST test",
    startsAt: new Date("2026-03-29T22:30:00.000Z"),
    timeZone: "Europe/Amsterdam",
  });
  assert.equal(rendered.body, "В 00:30: DST test");
  assert.equal(rendered.ctaUrl, "/me/plan?date=2026-03-30&focus=plan_dst");
}

{
  const rendered = renderNotificationContentCore("PLAN_TOMORROW_DIGEST", {
    digestDate: "2026-05-15",
    citySlug: "minsk",
    planItemIds: ["plan_1", "plan_2"],
    items: [
      {
        planItemId: "plan_1",
        activityId: "activity_1",
        eventTitle: "Детский спектакль",
        startsAt: new Date("2026-05-15T08:00:00.000Z"),
        endsAt: new Date("2026-05-15T09:30:00.000Z"),
        participantName: "Миша",
        placeName: "Театр кукол",
        address: "ул. Энгельса, 20",
        eventPath: "/minsk/events/spektakl",
        cityName: "Минск",
      },
      {
        planItemId: "plan_2",
        activityId: "activity_2",
        eventTitle: "Мастер-класс",
        startsAt: null,
        placeName: null,
        cityName: "Минск",
      },
    ],
  });

  assert.equal(rendered.title, "Ваш план на завтра");
  assert.equal(
    rendered.body,
    "Пятница, 15 мая\n\n11:00–12:30 · Детский спектакль\n👤 Миша\n📍 Театр кукол\nМинск, ул. Энгельса, 20\n\nВремя не указано · Мастер-класс\n📍 Минск",
  );
  assert.equal(rendered.ctaLabel, "Открыть мой план");
  assert.equal(rendered.ctaUrl, "/me/plan?date=2026-05-15");
}

{
  const context: PlanTomorrowDigestContext = {
    digestDate: "2026-12-09",
    planItemIds: ["p"],
    timeZone: "Europe/Berlin",
    items: [{
      planItemId: "p",
      eventTitle: "Секретный сеанс",
      startsAt: new Date("2026-12-09T17:00:00Z"),
      endsAt: new Date("2026-12-09T18:30:00Z"),
      cityName: "Минск",
      address: "Минск, пр-т Независимости, 58",
      eventPath: "/minsk/events/secret",
    }],
  };
  const rendered = renderNotificationContentCore("PLAN_TOMORROW_DIGEST", context);
  assert.equal(rendered.body, "Среда, 9 декабря\n\n18:00–19:30 · Секретный сеанс\n📍 Минск, пр-т Независимости, 58");
  assert.equal(buildScenarioTemplatePayloadCore("PLAN_TOMORROW_DIGEST", context).itemsText, rendered.body);
  const rows = buildDigestTelegramRows(context, "https://mamago.by");
  assert.equal(rows.length, 2);
  assert.equal(new URL(rows[0]![0]!.url!).pathname, "/minsk/events/secret");
  const mapUrl = new URL(rows[1]![0]!.url!);
  assert.equal(mapUrl.hostname, "www.google.com");
  assert.equal(mapUrl.searchParams.get("query"), "Минск, пр-т Независимости, 58");
  assert.equal(formatDigestAddress({ planItemId: "x", eventTitle: "x", cityName: "Минск", address: "г. МИНСК, улица" }), "г. МИНСК, улица");
  assert.deepEqual(buildDigestTelegramRows({
    ...context, items: [{ planItemId: "x", eventTitle: "x", cityName: "Минск" }],
  }, "https://mamago.by"), []);
}

console.log("notification-renderer tests: OK");
