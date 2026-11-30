import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isBusinessPartyEvent, isPartyOutboxEventCurrent, isPartyOutboxEventType, partyNotificationId,
  partyDateLabel, partyOutboxBackoff, partyOutboxCopy, partyOutboxActionUrl
} from "./partyOutbox.logic";
import { authorizeCronRequest } from "@/server/cron/authorizeCron";

assert.equal(partyNotificationId("event-1", "user-1"), partyNotificationId("event-1", "user-1"));
assert.notEqual(partyNotificationId("event-1", "user-1"), partyNotificationId("event-1", "user-2"));
assert.notEqual(partyNotificationId("event-1", "user-1"), partyNotificationId("event-2", "user-1"));
assert.equal(partyOutboxBackoff(0), 60_000);
assert.equal(partyOutboxBackoff(2), 240_000);
assert.equal(partyOutboxBackoff(20), 3_600_000);
for (const type of ["PARTY_REQUEST_SENT", "PARTY_QUOTE_SENT", "PARTY_REQUEST_DECLINED", "PARTY_REQUEST_EXPIRED", "PARTY_PREPAID_MARKED"]) {
  assert.equal(isPartyOutboxEventType(type), true);
  const copy = partyOutboxCopy({ type: type as "PARTY_REQUEST_SENT", offerTitle: "Квест", dateLabel: "2026-10-20" });
  assert.match(copy.body, /Квест/);
  assert.doesNotMatch(copy.body, /телефон|\+375/i);
}
assert.equal(isPartyOutboxEventType("UNKNOWN"), false);
// An expired quote notifies both sides; the business copy links to the inbox.
assert.equal(partyOutboxCopy({ type: "PARTY_QUOTE_EXPIRED", offerTitle: "Квест", dateLabel: "x" }).audience, "USER");
assert.equal(partyOutboxCopy({ type: "PARTY_QUOTE_EXPIRED_BUSINESS", offerTitle: "Квест", dateLabel: "x" }).audience, "BUSINESS");
assert.equal(isBusinessPartyEvent("PARTY_QUOTE_EXPIRED_BUSINESS"), true);
assert.equal(isBusinessPartyEvent("PARTY_QUOTE_EXPIRED"), false);
// The prepayment mark goes to the parent.
assert.equal(isBusinessPartyEvent("PARTY_PREPAID_MARKED"), false);
assert.equal(partyOutboxCopy({ type: "PARTY_PREPAID_MARKED", offerTitle: "Квест", dateLabel: "x" }).audience, "USER");
// Reminders go to the parent and are never held behind the business inbox flag.
for (const type of ["PARTY_REMINDER_48H", "PARTY_REMINDER_3H"] as const) {
  assert.equal(isPartyOutboxEventType(type), true);
  assert.equal(isBusinessPartyEvent(type), false);
  assert.equal(partyOutboxCopy({ type, offerTitle: "Квест", dateLabel: "x" }).audience, "USER");
}
assert.ok(heldPartyOutboxEventTypes({}).includes("PARTY_QUOTE_EXPIRED_BUSINESS"));
// #818 D1: a parent cancellation notifies the business about each closed request.
assert.equal(isBusinessPartyEvent("PARTY_REQUEST_CANCELLED"), true);
assert.equal(partyOutboxCopy({ type: "PARTY_REQUEST_CANCELLED", offerTitle: "Квест", dateLabel: "x" }).audience, "BUSINESS");
// Closed requests are classified ARCHIVE by bookingBucket: their links must open that tab.
for (const type of ["PARTY_REQUEST_CANCELLED", "PARTY_QUOTE_EXPIRED_BUSINESS"] as const) {
  assert.equal(partyOutboxCopy({ type, offerTitle: "x", dateLabel: "y" }).actionUrl,
    "/business/bookings?tab=archive&kind=party");
}
assert.equal(partyOutboxCopy({
  type: "PARTY_QUOTE_SENT", offerTitle: "Квест", dateLabel: "2026-10-20",
}).body.includes("Бронирование ещё не подтверждено"), true);
assert.equal(partyOutboxCopy({
  type: "PARTY_REQUEST_SENT", offerTitle: "Квест", dateLabel: "2026-10-20",
}).audience, "BUSINESS");
assert.equal(authorizeCronRequest(null, { NODE_ENV: "production" })?.status, 503);
assert.equal(authorizeCronRequest(null, { NODE_ENV: "production", CRON_SECRET: "secret" })?.status, 401);
assert.equal(authorizeCronRequest("Bearer secret", { NODE_ENV: "production", CRON_SECRET: "secret" }), null);

const worker = readFileSync("src/server/birthday/partyOutbox.service.ts", "utf8");
for (const invariant of [
  "skipDuplicates: true", "partyNotificationId(row.id, user.id)",
  "nextAttemptAt: { lte: now }", "attempts: { increment: 1 }",
  "notificationDelivery.findMany", "await dispatchDelivery(notification, user)",
  "getActiveTelegramConnection", // absence expected, dispatcher handles this
]) {
  if (invariant === "getActiveTelegramConnection") {
    assert.ok(!worker.includes(invariant), "Worker must reuse central dispatcher");
  } else {
    assert.ok(worker.includes(invariant), "Missing outbox invariant: " + invariant);
  }
}
assert.match(worker, /where: \{ notificationId: \{ in: ids \} \}/);
assert.match(worker, /alreadyAttempted\.has\(notification\.id\)/);
assert.ok(!worker.includes("notificationDelivery.count("), "Delivery presence must be batched per event");
assert.ok(!worker.includes("contactPhone: true"));
assert.ok(!worker.includes("customerPhone: true"));
// U-05: business events are never withheld behind an env flag...
assert.ok(!/BUSINESS_BOOKINGS_INBOX_UI|notIn:/.test(worker), "Business events must not be gated");
// ...and an event that no longer matches the request is closed without a notification.
{
  const at = (stage: "SENT" | "QUOTED" | "AWAITING_RECONFIRM" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "DECLINED" | "NOT_ACCEPTED",
    eventQuoteId: string | null = null) => ({ stage, latestQuoteId: "q2", eventQuoteId });
  assert.equal(isPartyOutboxEventCurrent("PARTY_REQUEST_SENT", at("SENT")), true);
  for (const stage of ["QUOTED", "EXPIRED", "CANCELLED", "DECLINED", "NOT_ACCEPTED", "CONFIRMED"] as const) {
    assert.equal(isPartyOutboxEventCurrent("PARTY_REQUEST_SENT", at(stage)), false, stage);
  }
  assert.equal(isPartyOutboxEventCurrent("PARTY_QUOTE_SENT", at("QUOTED", "q2")), true);
  assert.equal(isPartyOutboxEventCurrent("PARTY_QUOTE_SENT", at("QUOTED", "q1")), false, "superseded quote");
  assert.equal(isPartyOutboxEventCurrent("PARTY_QUOTE_ACCEPTED", at("AWAITING_RECONFIRM", "q2")), true);
  assert.equal(isPartyOutboxEventCurrent("PARTY_QUOTE_ACCEPTED", at("EXPIRED", "q2")), false);
  assert.equal(isPartyOutboxEventCurrent("PARTY_BOOKING_CONFIRMED", at("CONFIRMED", "q2")), true);
  assert.equal(isPartyOutboxEventCurrent("PARTY_BOOKING_CONFIRMED", at("CANCELLED", "q2")), false);
  for (const type of ["PARTY_REQUEST_DECLINED", "PARTY_REQUEST_EXPIRED", "PARTY_REQUEST_CANCELLED", "PARTY_QUOTE_CLOSED",
    "PARTY_QUOTE_EXPIRED", "PARTY_QUOTE_EXPIRED_BUSINESS"] as const) {
    assert.equal(isPartyOutboxEventCurrent(type, at("CANCELLED", "q1")), true, type);
  }
}
assert.ok(worker.indexOf("isPartyOutboxEventCurrent(row.eventType") < worker.indexOf("notification.createMany("));
// The worker publishes partyOutboxActionUrl, not the copy's actionUrl.
for (const type of ["PARTY_REQUEST_CANCELLED", "PARTY_QUOTE_EXPIRED_BUSINESS"] as const) {
  assert.equal(partyOutboxActionUrl(type, "r 1", "o1"), "/business/bookings?tab=archive&kind=party&request=r%201");
}
assert.equal(partyOutboxActionUrl("PARTY_QUOTE_ACCEPTED", "r1", "o1"), "/business/bookings?tab=action&kind=party&request=r1");
assert.match(worker, /const actionUrl = partyOutboxActionUrl\(row\.eventType, request\.id, order\.id\);/);
console.log("partyOutbox.contract.test.ts: OK");

// A cancellation request after confirmation informs the business; it does not cancel the booking.
{
  assert.equal(isPartyOutboxEventType("PARTY_CANCEL_REQUESTED"), true);
  assert.equal(isBusinessPartyEvent("PARTY_CANCEL_REQUESTED"), true);
  const copy = partyOutboxCopy({ type: "PARTY_CANCEL_REQUESTED", offerTitle: "Квест", dateLabel: "x" });
  assert.equal(copy.audience, "BUSINESS");
  assert.match(copy.body, /Бронь пока действует/);
  assert.equal(partyOutboxActionUrl("PARTY_CANCEL_REQUESTED", "r1", "o1"), "/business/bookings?tab=upcoming&kind=party&request=r1");
}

// A declined quote is not a cancelled party: the business must not read it as one.
{
  const rejected = partyOutboxCopy({ type: "PARTY_REQUEST_CANCELLED", offerTitle: "Квест", dateLabel: "5 декабря 2026", quoteRejected: true });
  assert.equal(rejected.audience, "BUSINESS");
  assert.equal(rejected.title, "Клиент отклонил предложение");
  assert.doesNotMatch(rejected.body, /отменил/);
  assert.match(partyOutboxCopy({ type: "PARTY_REQUEST_CANCELLED", offerTitle: "Квест", dateLabel: "x" }).title, /отменил праздник/);
  assert.equal(partyDateLabel(new Date("2026-12-05T00:00:00Z")), "5 декабря 2026");
  assert.equal(partyDateLabel(null), "указанную дату");
}

// The parent learns who cancelled a confirmed service, why, and what to do next.
{
  const copy = partyOutboxCopy({ type: "PARTY_BUSINESS_CANCELLED", offerTitle: "Квест", dateLabel: "x", reason: "Заболел ведущий.", wasPrepaid: true });
  assert.equal(copy.audience, "USER");
  assert.match(copy.body, /Причина: Заболел ведущий\. Выберите другого исполнителя/);
  assert.match(copy.body, /возврате предоплаты/);
  assert.equal(partyOutboxActionUrl("PARTY_BUSINESS_CANCELLED", "r1", "o1"), "/me/birthdays/o1");
}
