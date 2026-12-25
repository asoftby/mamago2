import assert from "node:assert/strict";
import { test } from "node:test";
import { partyAlternativeBlocker } from "./partyAlternativeRules";

const base = { orderStatus: "NEEDS_ALTERNATIVE" as const, role: "ANCHOR" as const, itemStatus: "NEEDS_DECISION" as const,
  confirmed: false, hasActiveInvites: false, openStages: ["CANCELLED"] };

test("a package anchor can be replaced once the package is lost, even with other services confirmed", () => {
  assert.equal(partyAlternativeBlocker(base), null);
});

test("an anchor still cannot be replaced while someone answers, or after confirmation", () => {
  assert.match(partyAlternativeBlocker({ ...base, openStages: ["SENT"] })!, /ещё отвечают/);
  assert.match(partyAlternativeBlocker({ ...base, confirmed: true })!, /уже подтверждена/);
  assert.match(partyAlternativeBlocker({ ...base, orderStatus: "ANCHOR_PENDING" })!, /недоступна/);
});
