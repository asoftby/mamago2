import assert from "node:assert/strict";
import { partyPlanAgreeBlocker, partyShouldComplete } from "./partyPlanStatus";

const confirmed = (role = "STANDALONE") => ({ role, status: "CONFIRMED" as const });

assert.match(partyPlanAgreeBlocker({ status: "ANCHOR_PENDING", items: [] })!, /основной исполнитель/);
assert.equal(partyPlanAgreeBlocker({ status: "ANCHOR_CONFIRMED", items: [confirmed("ANCHOR"), confirmed()] }), null);
assert.equal(partyPlanAgreeBlocker({ status: "ANCHOR_CONFIRMED", items: [
  confirmed("ANCHOR"), { role: "INCLUDED", status: "PLANNED" }, { role: "ADDON", status: "CANCELLED" },
] }), null, "package parts and removed services do not block");
assert.match(partyPlanAgreeBlocker({ status: "ANCHOR_CONFIRMED", items: [
  confirmed("ANCHOR"), { role: "ADDON", status: "REQUESTED" },
] })!, /не все исполнители ответили/);
assert.match(partyPlanAgreeBlocker({ status: "ANCHOR_CONFIRMED", items: [
  confirmed("ANCHOR"), { role: "STANDALONE", status: "DECLINED" },
] })!, /без исполнителя/);
assert.equal(partyPlanAgreeBlocker({ status: "AGREED", items: [] }), null, "repeat is idempotent");

const party = new Date("2026-12-05T00:00:00Z");
assert.equal(partyShouldComplete({ status: "AGREED", eventDate: party }, new Date("2026-12-05T20:00:00Z")), false);
assert.equal(partyShouldComplete({ status: "AGREED", eventDate: party }, new Date("2026-12-06T00:00:00Z")), true);
assert.equal(partyShouldComplete({ status: "ANCHOR_CONFIRMED", eventDate: party }, new Date("2026-12-07T00:00:00Z")), true);
assert.equal(partyShouldComplete({ status: "ANCHOR_PENDING", eventDate: party }, new Date("2026-12-07T00:00:00Z")), false,
  "an unconfirmed party never becomes completed");
assert.equal(partyShouldComplete({ status: "CANCELLED", eventDate: party }, new Date("2026-12-07T00:00:00Z")), false);

console.log("partyPlanStatus.test.ts: OK");
