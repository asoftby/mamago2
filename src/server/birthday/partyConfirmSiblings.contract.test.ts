import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (name: string) => readFileSync(`src/server/birthday/${name}`, "utf8");
const source = read("partyConfirm.service.ts");
const itemLock = source.indexOf('FROM "PartyOrderItem"');
const winnerClaim = source.indexOf('confirmedBookingRequestId: requestId');
const closing = source.indexOf("await closeCompetingPartyRequests(tx");
assert.ok(itemLock >= 0 && winnerClaim > itemLock && closing > winnerClaim);
// The automatic confirmation closes siblings the same way.
const auto = read("partyBusiness.service.ts");
assert.ok(auto.indexOf("await closeCompetingPartyRequests(tx") > auto.indexOf("confirmedBookingRequestId: requestId"));
const helper = read("partyCompetingRequests.ts");
for (const token of ["id: { not: winnerRequestId }", "status: BookingStatus.NEW",
  'partyStage: "NOT_ACCEPTED"', 'partyCloseReason: "NOT_SELECTED"',
  "partyQuote.updateMany", "REQUEST_WITHDRAWN", "partyOutbox.create",
  '":not-selected"']) assert.ok(helper.includes(token), token);
console.log("partyConfirmSiblings.contract.test.ts: OK");
