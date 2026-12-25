import assert from "node:assert/strict";
import { test } from "node:test";
import { submittedPartyCost, type CostItem } from "./partyCost";

const item = (role: string, status: string, mode: string | null, price: number | null, extra: Partial<CostItem> = {}): CostItem =>
  ({ role, status, offerId: role + (extra.offerId ?? ""), draftPriceModeSnapshot: mode, offerPriceSnapshot: price, ...extra });
const quoted = (price: number, status = "ACTIVE", stage = "QUOTED") =>
  [{ id: "r", partyStage: stage, partyQuotes: [{ status, priceByn: price }] }];

test("D: a 120 quote for a 100 service is expected as 605 and kept apart from confirmed money", () => {
  const cost = submittedPartyCost({ items: [
    item("ANCHOR", "REQUESTED", "EXACT", 485),
    item("STANDALONE", "PLANNED", "EXACT", 100, { requests: quoted(120) }),
  ] });
  assert.equal(cost.minimumByn, 605);
  assert.equal(cost.confirmedByn, 0);
  assert.equal(cost.expectedQuoteByn, 120);
  assert.equal(cost.exactByn, 485);
});

test("D: after the performer confirms, the same money moves to confirmed", () => {
  const cost = submittedPartyCost({ items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 485),
    item("STANDALONE", "CONFIRMED", "EXACT", 120),
  ] });
  assert.deepEqual([cost.confirmedByn, cost.expectedQuoteByn, cost.minimumByn], [605, 0, 605]);
});

test("A: package add-ons are counted until the package has a quote, then they live in its price", () => {
  const addons = { knownPriceByn: "50.00", unknownPriceCount: 0 };
  const draftLike = submittedPartyCost({ packageAddons: addons, items: [
    item("ANCHOR", "REQUESTED", "EXACT", 485), item("STANDALONE", "PLANNED", "EXACT", 100)] });
  assert.equal(draftLike.minimumByn, 635);
  const quotedPackage = submittedPartyCost({ packageAddons: addons, items: [
    item("ANCHOR", "REQUESTED", "EXACT", 485, { requests: quoted(535) }), item("STANDALONE", "PLANNED", "EXACT", 100)] });
  assert.equal(quotedPackage.minimumByn, 635);
  assert.equal(quotedPackage.expectedQuoteByn, 535);
  const confirmedPackage = submittedPartyCost({ packageAddons: addons, items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 535), item("STANDALONE", "PLANNED", "EXACT", 100)] });
  assert.equal(confirmedPackage.minimumByn, 635);
});

test("B: a service without a price is counted as unknown, never as zero", () => {
  const cost = submittedPartyCost({ items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 485), item("ADDON", "NEEDS_DECISION", null, null, { offerId: null }),
    item("STANDALONE", "PLANNED", "ON_REQUEST", null)] });
  assert.equal(cost.minimumByn, 485);
  assert.equal(cost.unknownCount, 1);
  assert.equal(cost.unresolvedCount, 1);
});

test("C: services included in the package add nothing", () => {
  const cost = submittedPartyCost({ items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 485), item("INCLUDED", "CONFIRMED", "EXACT", 120)] });
  assert.equal(cost.minimumByn, 485);
});

test("a cancelled, declined or expired service leaves the total; the accepted quote wins over an open one", () => {
  const cost = submittedPartyCost({ items: [
    item("ANCHOR", "CONFIRMED", "EXACT", 485),
    item("STANDALONE", "DECLINED", "EXACT", 100), item("STANDALONE", "EXPIRED", "EXACT", 70),
    item("STANDALONE", "REQUESTED", "FROM", 30, { requests: [
      ...quoted(90, "ACTIVE", "QUOTED"), { id: "r2", partyStage: "AWAITING_RECONFIRM", partyQuotes: [{ status: "ACCEPTED", priceByn: 110 }] }] })] });
  assert.equal(cost.minimumByn, 595);
  assert.equal(cost.expectedQuoteByn, 110);
});

test("cents are summed exactly", () => {
  const cost = submittedPartyCost({ items: [
    item("STANDALONE", "PLANNED", "EXACT", 0.1), item("STANDALONE", "PLANNED", "EXACT", 0.2)] });
  assert.equal(cost.minimumByn, 0.3);
});
