import assert from "node:assert/strict";
import { childrenCountFromGuestsGroup } from "./partyReviewPrefill";
import { lastSubmittedContactQuery, partyContactPrefill } from "../../../../server/birthday/partyContactPrefill";

assert.equal(childrenCountFromGuestsGroup("up5"), 5);
assert.equal(childrenCountFromGuestsGroup("5-10"), 10);
assert.equal(childrenCountFromGuestsGroup("15plus"), null, "an open range is never turned into an exact count");
assert.equal(childrenCountFromGuestsGroup(null), null);

const verified = { displayName: " Анна ", phoneE164: "+375291112233", phoneVerifiedAt: new Date() };
const unverified = { ...verified, phoneVerifiedAt: null };

assert.deepEqual(partyContactPrefill(verified, null), { name: "Анна", phone: "+375291112233" });
assert.deepEqual(partyContactPrefill(unverified, null), { name: "Анна", phone: null }, "unverified account phone is not offered");
assert.deepEqual(
  partyContactPrefill(unverified, { contactName: "Мама Ани", contactPhone: "+375440000000" }),
  { name: "Мама Ани", phone: "+375440000000" },
  "contact from the last party wins",
);
assert.deepEqual(
  partyContactPrefill({ displayName: null, phoneE164: null, phoneVerifiedAt: null }, { contactName: "  ", contactPhone: null }),
  { name: null, phone: null },
);

const query = lastSubmittedContactQuery("owner-1");
assert.deepEqual(query.where, { ownerUserId: "owner-1", contactPhone: { not: null }, submittedAt: { not: null } },
  "an unsubmitted draft never supplies the contact");
assert.deepEqual(query.orderBy, [{ submittedAt: "desc" }, { id: "desc" }]);

console.log("partyReviewPrefill.test.ts: OK");
