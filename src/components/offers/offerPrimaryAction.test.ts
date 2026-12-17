import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hasReachableOfferPrimaryAction, offerStickyPriceSuffix } from "./offerPrimaryAction";

const base = {
  data: { hasPrimaryAction: true, classSlotBookingEnabled: false, resolvedCta: undefined, cta: { primaryLabel: "Записаться" } },
  partyHref: null, isClassOffer: true, hasDirectRequest: false, hasCustomPrimary: false, shiftCount: 0,
} as unknown as Parameters<typeof hasReachableOfferPrimaryAction>[0];
type Patch = Omit<Partial<typeof base>, "data"> & { data?: Record<string, unknown> };
const reach = (patch: Patch) =>
  hasReachableOfferPrimaryAction({ ...base, ...patch, data: { ...base.data, ...(patch.data ?? {}) } } as typeof base);

// No channel at all: the button would only show an error toast.
assert.equal(reach({}), false);
assert.equal(reach({ data: { hasPrimaryAction: false, classSlotBookingEnabled: true } }), false, "server says no action");
// Every real channel keeps the button.
assert.equal(reach({ partyHref: "/minsk/birthday/make?base=1" }), true);
assert.equal(reach({ data: { classSlotBookingEnabled: true } }), true);
assert.equal(reach({ hasDirectRequest: true }), true, "class request form");
assert.equal(reach({ isClassOffer: false, hasDirectRequest: true }), false, "non-class request form lives in its own button");
assert.equal(reach({ hasCustomPrimary: true }), true);
assert.equal(reach({ shiftCount: 2 }), true);
assert.equal(reach({ data: { cta: { primaryLabel: "x", phone: "+375 (29) 000-00-00" } } }), true);
assert.equal(reach({ data: { cta: { primaryLabel: "x", phone: " - " } } }), false, "phone without digits");
assert.equal(reach({ data: { cta: { primaryLabel: "x", phones: ["+375290000000"] } } }), true);
assert.equal(reach({ data: { resolvedCta: { actionKind: "EXTERNAL" } } }), true);

assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: false }), undefined, "visit keeps «билет»");
assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: true }), null, "class: no «билет»");
assert.equal(offerStickyPriceSuffix({ isPartyOffer: true, isClassOffer: false }), null);
assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: false, priceUnit: "/ месяц" }), null);

// The page uses one policy for hero, sticky bar and promo block.
const page = readFileSync(join(__dirname, "OfferPageView.tsx"), "utf8");
assert.ok(page.includes("hasPurchaseUrl={hasReachablePrimaryAction}"));
assert.equal(page.split("data={actionData}").length - 1, 2, "both heroes");
assert.ok(page.includes("hasReachablePrimaryAction && data.promoCta && <OfferPromoCta"));

// Class booking form: no «нет занятий» before a group is chosen, a reason for a disabled
// submit, no empty extras block and a way to the cabinet after a signed-in request.
const overlay = readFileSync(join(__dirname, "ClassBookingOverlay.tsx"), "utf8");
assert.ok(overlay.includes("!loading && !awaitingGroup && visibleSlots.length === 0"));
assert.ok(overlay.includes("Выберите группу, чтобы увидеть её расписание."));
assert.ok(!overlay.includes("Дополнительных услуг нет."));
assert.ok(overlay.includes("(optionsLoading || optionsError || bookingOptions.length > 0) && <fieldset"));
assert.ok(overlay.includes('<Link href="/me/bookings">Мои записи</Link>'));
// Guest note only when prefill said «not signed in»; a failed prefill keeps the link.
assert.ok(overlay.includes("useState<boolean | null>(null)") && overlay.includes("authenticated !== false ?"));
assert.ok(overlay.includes("{submitHint && <p"));

assert.ok(overlay.includes("classTariffPriceLabel(tariff.price, tariff.unit)"));

console.log("offerPrimaryAction tests passed");
