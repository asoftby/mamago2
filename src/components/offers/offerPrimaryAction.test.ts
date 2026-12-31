import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hasReachableOfferPrimaryAction, offerStickyPriceSuffix, resolveClassRequestFallback } from "./offerPrimaryAction";
import { resolveCanonicalCta } from "@/lib/cta-platform/resolver";

const base = {
  data: { hasPrimaryAction: true, classSlotBookingEnabled: false, resolvedCta: undefined, cta: { primaryLabel: "Записаться" } },
  partyHref: null, isClassOffer: true, hasDirectRequest: false, hasCustomPrimary: false, shiftCount: 0,
} as unknown as Parameters<typeof hasReachableOfferPrimaryAction>[0];
type Patch = Omit<Partial<typeof base>, "data"> & { data?: Record<string, unknown> };
const reach = (patch: Patch) =>
  hasReachableOfferPrimaryAction({ ...base, ...patch, data: { ...base.data, ...(patch.data ?? {}) } } as typeof base);

// Disabled explicit booking modes resolve to PAGE and must use the direct enquiry.
const fallback = (action: Parameters<typeof resolveClassRequestFallback>[0]["action"], hasDirectRequest = true, isClassOffer = true) =>
  resolveClassRequestFallback({ action, hasDirectRequest, isClassOffer });
assert.equal(fallback("PAGE"), "DIRECT");
assert.equal(fallback(null), "DIRECT");
assert.equal(fallback("REQUEST"), "BOOKING");
assert.equal(fallback("SLOTS"), "BOOKING");
assert.equal(fallback("NONE"), null);
assert.equal(fallback("EXTERNAL"), null);
assert.equal(fallback("PAGE", false), null);
assert.equal(fallback("PAGE", true, false), null);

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
assert.equal(reach({ data: { cta: { primaryLabel: "x", phone: "+" } } }), false, "a plus sign is not a callable number");
// A single phone is dialled through cta.phone; a list alone opens the modal only with 2+ entries.
const phones = [
  { value: "+375290000000", href: "tel:+375290000000", label: "Основной номер", isPrimary: true },
  { value: "+375330000000", href: "tel:+375330000000", label: "Дополнительный номер", isPrimary: false },
];
assert.equal(reach({ data: { cta: { primaryLabel: "x", phones: phones.slice(0, 1) } } }), false);
assert.equal(reach({ data: { cta: { primaryLabel: "x", phones } } }), true);

const external = (url: string) => resolveCanonicalCta({
  entityType: "OFFER", entity: { id: "offer", bookingMode: "EXTERNAL", bookingExternalUrl: url },
});
const available = external("https://example.org/booking");
const unavailable = external("legacy-invalid-url");
assert.equal(reach({ data: { resolvedCta: available } }), true);
assert.equal(unavailable.actionKind, "EXTERNAL");
assert.equal(unavailable.availability, "UNAVAILABLE");
assert.equal(reach({ data: { resolvedCta: unavailable } }), false);
assert.equal(reach({ data: { resolvedCta: { actionKind: "EXTERNAL", availability: "AVAILABLE" } } }), false);
// The external branch precedes direct/custom requests, shifts and fallback phones in the handler.
assert.equal(reach({
  hasDirectRequest: true, hasCustomPrimary: true, shiftCount: 1,
  data: { resolvedCta: unavailable, cta: { primaryLabel: "x", phone: "+375290000000" } },
}), false);
// The builder and configured class slots take precedence over external resolution.
assert.equal(reach({ partyHref: "/minsk/birthday/make?base=1", data: { resolvedCta: unavailable } }), true);
assert.equal(reach({ data: { classSlotBookingEnabled: true, resolvedCta: unavailable } }), true);
assert.equal(reach({ data: { hasPrimaryAction: false, resolvedCta: available } }), false);

assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: false }), undefined, "visit keeps «билет»");
assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: true }), null, "class: no «билет»");
assert.equal(offerStickyPriceSuffix({ isPartyOffer: true, isClassOffer: false }), null);
assert.equal(offerStickyPriceSuffix({ isPartyOffer: false, isClassOffer: false, priceUnit: "/ месяц" }), null);

// The page uses one policy for hero, sticky bar and promo block.
const page = readFileSync(join(__dirname, "OfferPageView.tsx"), "utf8");
assert.ok(page.includes("hasPurchaseUrl={hasReachablePrimaryAction && !booked}"));
assert.ok(page.includes('primaryHref={!partyHref && !data.classSlotBookingEnabled && data.resolvedCta?.actionKind === "EXTERNAL"'));
assert.equal(page.split("data={actionData}").length - 1, 2, "both heroes");
assert.ok(page.includes("hasReachablePrimaryAction && !booked && data.promoCta && <OfferPromoCta"));

// Class booking form: no «нет занятий» before a group is chosen, a reason for a disabled
// submit, no empty extras block and a way to the cabinet after a signed-in request.
const overlay = readFileSync(join(__dirname, "ClassBookingOverlay.tsx"), "utf8");
assert.ok(overlay.includes("!loading && !awaitingGroup && visibleSlots.length === 0"));
assert.ok(overlay.includes("Выберите группу, чтобы увидеть её расписание."));
assert.ok(!overlay.includes("Дополнительных услуг нет."));
assert.ok(overlay.includes("(optionsLoading || optionsError || bookingOptions.length > 0) && <fieldset"));
assert.ok(overlay.includes("<RequestSent requestNumber={requestNumber}"));
// Guest note only when prefill said «not signed in»; a failed prefill keeps the link.
assert.ok(overlay.includes("useState<boolean | null>(null)") && overlay.includes("authenticated={authenticated !== false}"));
assert.ok(overlay.includes("{submitHint && <p"));

assert.ok(overlay.includes("classTariffPriceLabel(tariff.price, tariff.unit)"));

console.log("offerPrimaryAction tests passed");
