import assert from "node:assert/strict";
import { canEditExternalParticipation, externalParticipationDeadline } from "./externalParticipation";
import { planEventRowPresentation } from "./planEventRowPresentation";
import type { PlanItemWithActivity } from "../types/event";

const now = new Date("2026-12-09T10:00:00Z");
const base: PlanItemWithActivity = {
  id: "p", userId: "u", activityId: "a", date: "2026-12-09",
  startsAt: null, title: null, coverImageUrl: null, createdAt: now,
  eventPublic: true, booking: null, eventSessionCount: 1,
  effectiveStartsAt: new Date("2026-12-09T15:00:00Z"),
  eventCta: { kind: "link", label: "Купить билет", url: "https://example.com/tickets" },
  activity: {
    id: "a", slug: "event", title: "Секретный сеанс", type: "EVENT",
    coverImageUrl: null, ageLabel: null, eventCategory: null,
    priceMode: "EXACT", priceFrom: 20, priceText: null, currency: "BYN",
    status: "PUBLISHED", owner: null, venue: null,
    place: { title: "Кинотеатр", shortAddress: "ул. Ленина, 10", formattedAddr: null, customAddress: null, city: { name: "Минск" } },
    scheduleJson: { participationMode: "external-link" },
  },
};
const recovered = planEventRowPresentation(base, now)!;
assert.equal(recovered.timeLabel, "18:00");
assert.equal(recovered.venueName, "Кинотеатр");
assert.equal(recovered.address, "г.Минск, ул.Ленина, 10");
assert.equal(recovered.status, "Нужно купить билет");
assert.equal(recovered.cta?.label, "Купить билет");
assert.equal(base.startsAt, null, "must not mutate selected occurrence");
const ambiguous = planEventRowPresentation({ ...base, effectiveStartsAt: null, eventSessionCount: 3 }, now)!;
assert.equal(ambiguous.timeLabel, "Сеанс не выбран");
assert.equal(ambiguous.needsSession, true);
assert.equal(ambiguous.cta, null, "choose occurrence before buying");
const unknown = planEventRowPresentation({ ...base, effectiveStartsAt: null, eventSessionCount: 0 }, now)!;
assert.equal(unknown.timeLabel, "Время не указано");
const registration: PlanItemWithActivity = { ...base, activity: { ...base.activity!, bookingEnabled: true, scheduleJson: { participationMode: "request" } }, eventCta: { kind: "booking", label: "Записаться" } };
assert.equal(planEventRowPresentation(registration, now)?.status, "Нужно записаться");
const confirmed: PlanItemWithActivity = { ...registration, booking: { status: "CONFIRMED", label: "Подтверждено", requestedDate: base.date, requestedTime: "18:00", isMine: false, bookedByName: "Таня" } };
assert.equal(planEventRowPresentation(confirmed, now)?.status, "Запись подтверждена · Таня");
for (const status of ["NEW", "CONFIRMED"] as const) {
  const row = planEventRowPresentation({ ...confirmed, booking: {
    ...confirmed.booking!, status, sessionUnavailable: true, label: "Сеанс отменён",
  } }, now);
  assert.equal(row?.status, "Сеанс отменён · Таня");
  assert.equal(row?.confirmed, false);
  assert.equal(row?.cta, null);
}
assert.equal(planEventRowPresentation(confirmed, now)?.cta, null);
assert.equal(planEventRowPresentation({ ...confirmed, booking: { ...confirmed.booking!, status: "NEW" } }, now)?.cta, null);
assert.equal(planEventRowPresentation({ ...base, eventPublic: false }, now)?.cta, null);
assert.equal(planEventRowPresentation({ ...base, eventPublic: false }, now)?.status, "Событие недоступно");
assert.equal(planEventRowPresentation({ ...base, date: "2026-12-08" }, now)?.cta, null);
assert.equal(planEventRowPresentation({ ...base, activity: { ...base.activity!, scheduleJson: { participationMode: "walk-in" } }, eventCta: null }, now)?.status, "Предварительная запись не нужна");
assert.equal(planEventRowPresentation({ ...base, activity: { ...base.activity!, scheduleJson: { participationMode: "prebook", prebookMethod: "phone", prebookPhone: "+375 29 123 45 67" } }, eventCta: null }, now)?.phone, "tel:+375291234567");
assert.equal(planEventRowPresentation({ ...base, activity: null }, now), null);
const withdrawn = planEventRowPresentation({ ...base, effectiveStartsAt: null, eventSessionCount: 0, externalParticipation: null }, now)!;
assert.equal(withdrawn.status, "Сеанс недоступен");
assert.equal(withdrawn.cta, null);
assert.equal(withdrawn.external, null);
const multiple = planEventRowPresentation({ ...base, effectiveStartsAt: null, eventSessionCount: 2, externalParticipation: null }, now)!;
assert.equal(multiple.needsSession, true);
assert.equal(multiple.cta, null);
const start = new Date("2026-12-09T15:00:00Z");
const before = new Date(start.getTime() - 1);
const after = new Date(start.getTime() + 1);
for (const kind of ["ticket", "registration"] as const) {
  for (const confirmed of [false, true]) {
    const externalParticipation = { kind, activityId: "a", confirmed, startsAt: start.toISOString() };
    const externalItem = { ...base, externalParticipation };
    const editable = planEventRowPresentation(externalItem, before)!;
    assert.equal(editable.externalEditable, true);
    assert.ok(editable.cta);
    for (const now of [start, after, new Date("2026-12-10T10:00:00Z")]) {
      const closed = planEventRowPresentation(externalItem, now)!;
      assert.equal(closed.externalEditable, false);
      assert.equal(closed.external?.confirmed, confirmed);
      assert.equal(closed.confirmed, confirmed);
      assert.equal(closed.cta, null);
      assert.equal(closed.phone, null);
      assert.equal(closed.status, kind === "ticket"
        ? (confirmed ? "Билеты куплены" : "Билеты не отмечены")
        : (confirmed ? "Вы записаны" : "Запись не отмечена"));
    }
  }
}
const phoneEvent = { ...base, activity: { ...base.activity!, scheduleJson: { participationMode: "prebook", prebookMethod: "phone", prebookPhone: "+375 29 123 45 67" } },
  eventCta: null, externalParticipation: { kind: "registration" as const, activityId: "a", confirmed: true, startsAt: start.toISOString() } };
assert.ok(planEventRowPresentation(phoneEvent, before)?.phone);
assert.equal(planEventRowPresentation(phoneEvent, start)?.phone, null);
const openEnded = { ...base, effectiveStartsAt: start, externalParticipation: { kind: "ticket" as const, activityId: "a", confirmed: false, startsAt: null } };
assert.equal(planEventRowPresentation(openEnded, after)?.externalEditable, true);
const midnight = new Date("2026-12-09T21:00:00Z");
assert.equal(externalParticipationDeadline(base.date, null), midnight.getTime());
assert.equal(canEditExternalParticipation(base.date, null, new Date(midnight.getTime() - 1)), true);
assert.equal(canEditExternalParticipation(base.date, null, midnight), false);
assert.equal(planEventRowPresentation(openEnded, midnight)?.cta, null);
console.log("planEventRowPresentation tests: OK");

const kiber = { ...registration, eventCta: null, activity: {
  ...registration.activity!, place: { ...base.activity!.place!, shortAddress: "ул. Мястровская 8, Минск, Минская область 220062" },
} };
assert.equal(planEventRowPresentation(kiber, now)?.address, "г.Минск, ул.Мястровская, 8");
assert.equal(planEventRowPresentation(kiber, now)?.status, "Запись недоступна");
assert.equal(planEventRowPresentation({ ...kiber, eventPublic: false }, now)?.registrationUnavailable, false);
assert.equal(planEventRowPresentation({ ...kiber, eventSessionCount: 2 }, now)?.registrationUnavailable, false);
