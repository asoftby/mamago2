import assert from "node:assert/strict";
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
assert.equal(recovered.address, "Минск, ул. Ленина, 10");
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
console.log("planEventRowPresentation tests: OK");
