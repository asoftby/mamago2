import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { overlapsBookingWindow } from "./partyAvailabilityPreview.logic";
import { nextPartyPreviewBatch, PARTY_PREVIEW_BATCH_SIZE, PARTY_PREVIEW_INTERVAL_MS } from "@/lib/birthday/partyAvailability";
const route = readFileSync("src/app/api/public/party-availability/route.ts", "utf8");
const service = readFileSync("src/server/birthday/partyAvailabilityPreview.service.ts", "utf8");
for (const check of ["checkRateLimit", "finalConfirmationRequired: true", "private, no-store", "childrenCount", "adultsCount"]) {
  assert.ok(route.includes(check), "Missing public preview guard: " + check);
}
for (const check of ["isWithinSchedule", "minskBookingWindow", "calendarBlock.findMany", "bookingAllocation.findMany", 'status: "CONFIRMED"', 'status: "HELD"', '"AVAILABLE"', '"UNAVAILABLE"', '"UNKNOWN"']) {
  assert.ok(service.includes(check), "Missing availability rule: " + check);
}
assert.ok(!service.includes("bookingAllocation.create"), "preview must never reserve resources");
assert.ok(!service.includes("calendarBlock.findFirst"), "calendar blocks must use batched lookup");
assert.ok(!service.includes("bookingAllocation.findFirst"), "allocations must use batched lookup");
assert.match(service, /bookingUnitId: \{ in: ids \}/);
const at = (minutes: number) => new Date(2026, 0, 1, 0, minutes);
const window = { blockStart: at(60), blockEnd: at(120) };
assert.equal(overlapsBookingWindow({ blockStart: at(0), blockEnd: at(60) }, window), false);
assert.equal(overlapsBookingWindow({ blockStart: at(120), blockEnd: at(180) }, window), false);
assert.equal(overlapsBookingWindow({ blockStart: at(59), blockEnd: at(61) }, window), true);
assert.equal(overlapsBookingWindow({ blockStart: at(119), blockEnd: at(121) }, window), true);
assert.equal(overlapsBookingWindow({ blockStart: at(60), blockEnd: at(120) }, window), true);
// Public preview must not expose free rooms owned by a different business.
assert.match(service, /place:\s*\{ select: \{ ownerBusinessId: true \} \}/);
assert.match(service, /bookingUnit:\s*\{ businessId \}/);
// The route keeps the same privileged-IP rate limit and returns either the compatibility shape or a bounded batch.
assert.match(route, /max\(batch \? PARTY_PREVIEW_BATCH_SIZE : 1\)/);
assert.match(route, /previewPartyOffersAvailability/);
assert.match(service, /where: \{ OR: conditions \}/);
assert.match(service, /offerId: offer\.id, bookingUnit: \{ businessId \}/);
assert.equal((service.match(/prisma\.offer\.findMany\(/g) ?? []).length, 1);
assert.equal((service.match(/prisma\.bookingUnitOffer\.findMany\(/g) ?? []).length, 1);
const seen = new Set(["0", "1"]);
const visibleIds = Array.from({ length: 500 }, (_, index) => String(index));
const first = nextPartyPreviewBatch(visibleIds, seen);
assert.equal(first.length, PARTY_PREVIEW_BATCH_SIZE);
assert.deepEqual(first, visibleIds.slice(2, 2 + PARTY_PREVIEW_BATCH_SIZE));
assert.deepEqual(nextPartyPreviewBatch(["3", "3", "0"], seen), ["3"]);
assert.ok(PARTY_PREVIEW_INTERVAL_MS >= 3_000);
const hook = readFileSync("src/features/birthday/builder/hooks/useOfferAvailability.ts", "utf8");
assert.match(hook, /IntersectionObserver/);
assert.match(hook, /nextPartyPreviewBatch\(visible, completed\)/);
assert.match(hook, /controller\.abort\(\)/);
assert.match(hook, /params\.append\("offerIds", id\)/);
console.log("partyAvailabilityPreview.test.ts: OK");
