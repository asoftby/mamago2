import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { submittedCostOf, withDraftEstimate } from "./partyDraftEstimate";

const D = (v: number | null) => (v === null ? null : new Prisma.Decimal(v));
const item = (role: string, status: string, mode: string | null, price: number | null, requests: unknown[] = []) =>
  ({ role, status, offerId: role, draftPriceModeSnapshot: mode, offerPriceSnapshot: D(price), requests } as never);

test("a submitted party keeps a total: confirmed anchor 485 + photographer quote 120 = 605", () => {
  const party = withDraftEstimate({ status: "ANCHOR_CONFIRMED", items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 485),
    item("STANDALONE", "REQUESTED", "EXACT", 100, [
      { id: "r1", partyStage: "QUOTED", partyQuotes: [{ status: "ACTIVE", priceByn: D(120) }] }]),
  ] });
  const cost = submittedCostOf(party);
  assert.ok(cost);
  assert.deepEqual([cost.confirmedByn, cost.expectedQuoteByn, cost.minimumByn], [485, 120, 605]);
});

test("a draft keeps the draft estimate and has no submitted cost; a cancelled party has none", () => {
  const draft = withDraftEstimate({ status: "DRAFT", items: [item("ANCHOR", "PLANNED", "EXACT", 485)] });
  assert.equal(submittedCostOf(draft), null);
  assert.equal((draft as unknown as { estimate: { minimumByn: number } }).estimate.minimumByn, 485);
  assert.equal(submittedCostOf(withDraftEstimate({ status: "CANCELLED", items: [item("ANCHOR", "CANCELLED", "EXACT", 485)] })), null);
});
