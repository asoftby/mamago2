import assert from "node:assert/strict";
import { isParallelAddonCategory, partyConfirmStatuses, partyRespondStatuses } from "./partyParallelAddons";

const on = { PARTY_PARALLEL_ADDONS_ENABLED: "true" };
const off = {};

assert.deepEqual(partyRespondStatuses(false, off), ["ANCHOR_PENDING", "ANCHOR_CONFIRMED"], "flag off keeps today's rules");
assert.deepEqual(partyConfirmStatuses(false, off), ["ANCHOR_CONFIRMED"]);
assert.deepEqual(partyConfirmStatuses(true, on), ["ANCHOR_PENDING"], "the anchor rules never change");
assert.deepEqual(partyRespondStatuses(true, on), ["ANCHOR_PENDING", "ANCHOR_CONFIRMED"]);
assert.ok(partyRespondStatuses(false, on).includes("NEEDS_ALTERNATIVE"));
assert.ok(partyConfirmStatuses(false, on).includes("ANCHOR_PENDING"));
assert.ok(!partyConfirmStatuses(false, on).includes("CANCELLED"));
assert.equal(isParallelAddonCategory("PHOTO"), true);
assert.equal(isParallelAddonCategory("DECOR"), false, "decor needs the venue");

console.log("partyParallelAddons.test.ts: OK");
