/** Запуск: pnpm exec tsx src/server/services/notificationDeliveryDedupeKey.test.ts */
import assert from "node:assert/strict";
import { buildDeliveryDedupeKey } from "./notificationDeliveryDedupeKey";

const base = { userId: "u1", type: "SYSTEM" as const, entityType: "BOOKING" as const, entityId: "r1" };
const party = (outboxId: string) => buildDeliveryDedupeKey(
  { ...base, metadata: { source: "PARTY_OUTBOX", outboxId } }, "TELEGRAM");

// Two different events of one party request are both delivered; a retry of one is not repeated.
assert.notEqual(party("quote-sent"), party("confirmed"));
assert.equal(party("confirmed"), party("confirmed"));
// Everything else keeps its existing key.
assert.equal(buildDeliveryDedupeKey({ ...base, type: "BOOKING_CONFIRMED", metadata: null }, "EMAIL"),
  "u1:BOOKING_CONFIRMED:BOOKING:r1:EMAIL");
assert.equal(buildDeliveryDedupeKey({ ...base, type: "BOOKING_STALE", metadata: null }, "EMAIL"), null);
console.log("notificationDeliveryDedupeKey.test.ts: OK");
