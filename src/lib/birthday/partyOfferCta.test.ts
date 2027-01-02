import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canBePartyBase, isPartyProductType, partyBuilderHref, partyOfferFormatLabel, PARTY_OFFER_PRIMARY_LABEL, partyTakesDirectRequest,
} from "./partyOfferCta";
import { placeTypeForBase } from "../../features/birthday/builder/lib/catalogSelection";
import type { BirthdayCatalogItem } from "../../features/birthday/builder/lib/realCatalog";

assert.equal(isPartyProductType("PARTY_PACKAGE"), true);
assert.equal(isPartyProductType("PARTY_SERVICE"), true);
assert.equal(isPartyProductType("REGULAR_ACTIVITY"), false);
assert.equal(isPartyProductType(null), false);
assert.equal(partyBuilderHref("minsk", "o 1&x"), "/minsk/birthday/make?base=o%201%26x");
assert.equal(partyOfferFormatLabel("PARTY_PACKAGE"), "Праздник под ключ");
assert.equal(partyOfferFormatLabel("PARTY_SERVICE"), "Услуга для праздника");
assert.equal(PARTY_OFFER_PRIMARY_LABEL, "Заказать");
assert.equal(partyTakesDirectRequest(null), true);
assert.equal(partyTakesDirectRequest("REQUEST_ONLY"), true);
assert.equal(partyTakesDirectRequest("NONE"), false);
assert.equal(partyTakesDirectRequest("EXTERNAL"), false);

// Only offers that can start a party lead to the builder.
assert.equal(canBePartyBase("PARTY_PACKAGE", null, "ON_SITE"), true);
assert.equal(canBePartyBase("PARTY_SERVICE", "VENUE", null), true);
assert.equal(canBePartyBase("PARTY_SERVICE", "ANIMATOR", "OFF_SITE"), true);
assert.equal(canBePartyBase("PARTY_SERVICE", "SHOW", null), true);
assert.equal(canBePartyBase("PARTY_SERVICE", "ANIMATOR", "ON_SITE"), false);
for (const category of ["CAKE", "DECOR", "PHOTO", "FOOD", "OTHER", null]) {
  assert.equal(canBePartyBase("PARTY_SERVICE", category, "BOTH"), false, String(category));
}

const item = (patch: Partial<BirthdayCatalogItem>): BirthdayCatalogItem => ({
  id: "o", title: "Пакет", productType: "PARTY_PACKAGE", category: null,
  businessId: "b", businessName: "B", placeId: "p", placeTitle: "P", coverImage: null,
  priceFrom: 100, priceMode: "FROM", currency: "BYN", ageMinMonths: null, ageMaxMonths: null,
  minChildren: null, maxChildren: null, locationType: "ON_SITE", includedCategories: [],
  prepaymentTerms: null, cancellationTerms: null, ...patch,
});
// On-site package anchors a party at the venue; a mobile one at home.
assert.equal(placeTypeForBase(item({ locationType: "ON_SITE" })), "VENUE");
assert.equal(placeTypeForBase(item({ locationType: "BOTH" })), "VENUE");
assert.equal(placeTypeForBase(item({ locationType: "OFF_SITE" })), "HOME");
// An untyped legacy package is never assumed mobile, but stays a venue base.
assert.equal(placeTypeForBase(item({ locationType: null })), "VENUE");
assert.equal(placeTypeForBase(item({ productType: "PARTY_SERVICE", category: "VENUE" })), "VENUE");
assert.equal(placeTypeForBase(item({ productType: "PARTY_SERVICE", category: "ANIMATOR", locationType: "OFF_SITE" })), "HOME");
// An on-site animator cannot anchor any format.
assert.equal(placeTypeForBase(item({ productType: "PARTY_SERVICE", category: "ANIMATOR", locationType: "ON_SITE" })), null);

// The offer page orders party offers in their own window, never as a class or Direct message.
const view = readFileSync(new URL("../../components/offers/OfferPageView.tsx", import.meta.url), "utf8");
assert.match(view, /const isClassOffer = !partyOrder &&/);
assert.match(view, /const directSlot = direct && !partyOrder &&/);
assert.match(view, /if \(partyOrder\) \{\s*setPartyOrderOpen\(true\);/);
const data = readFileSync(new URL("../offer/offerPageData.ts", import.meta.url), "utf8");
assert.match(data, /isDeferredPublicFeatureEnabled\("birthdayBuilder"\)/);
assert.match(data, /primaryLabel = PARTY_OFFER_PRIMARY_LABEL/);

console.log("partyOfferCta: ok");
