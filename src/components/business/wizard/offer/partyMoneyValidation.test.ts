import { test } from "node:test";
import assert from "node:assert/strict";
import { getDefaultFormData } from "./defaults";
import { MONEY_FORMAT_ERROR } from "@/lib/money/parseMoney";
import type { OfferFormData } from "./types";

// The public-access barrel reaches a client phone-input stylesheet; node tests
// only exercise the synchronous validation functions, not UI styles.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { validateForSubmit, getPartyDraftMoneyError } = require("./validation") as typeof import("./validation");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildOfferUpdatePayload, mapOfferToFormData } = require("./mappers") as typeof import("./mappers");

function offer(patch: Partial<OfferFormData>): OfferFormData {
  const data = getDefaultFormData("place-id");
  data.offerWizardType = "SINGLE";
  data.title = "Праздник";
  data.pricingMode = "single";
  return { ...data, ...patch };
}

const submitHasMoneyError = (data: OfferFormData) =>
  validateForSubmit(data, "v2").errors.includes(MONEY_FORMAT_ERROR);

test("party submit is blocked by an invalid main price, boundaries", () => {
  const cases: Array<[string, boolean]> = [
    ["0", true], ["0,001", true], ["1 000", true], ["9999999,99", false],
    ["120abc", true], ["120,50", false], ["120.5", false],
  ];
  for (const [singlePrice, blocked] of cases) {
    const result = validateForSubmit(offer({ productType: "PARTY_SERVICE", singlePrice }), "v2");
    assert.equal(result.errors.includes(MONEY_FORMAT_ERROR), blocked, singlePrice);
    if (blocked) assert.equal(result.isComplete, false, singlePrice);
  }
  // Empty is "not set", reported as missing, never accepted as zero.
  const empty = validateForSubmit(offer({ productType: "PARTY_SERVICE", singlePrice: "" }), "v2");
  assert.equal(empty.isComplete, false);
  assert.ok(empty.errors.includes("Укажите цену"));
});

test("party package keeps ON_REQUEST and FROM", () => {
  assert.equal(submitHasMoneyError(offer({ productType: "PARTY_PACKAGE", partyPriceMode: "ON_REQUEST", singlePrice: "" })), false);
  assert.equal(submitHasMoneyError(offer({ productType: "PARTY_PACKAGE", partyPriceMode: "FROM", singlePrice: "80" })), false);
  assert.equal(submitHasMoneyError(offer({ productType: "PARTY_PACKAGE", partyPriceMode: "FROM", singlePrice: "0" })), true);
});

test("party draft save refuses malformed money but allows an empty price", () => {
  assert.equal(getPartyDraftMoneyError(offer({ productType: "PARTY_SERVICE", singlePrice: "" })), null);
  assert.equal(getPartyDraftMoneyError(offer({ productType: "PARTY_SERVICE", singlePrice: "120abc" })), MONEY_FORMAT_ERROR);
  assert.equal(getPartyDraftMoneyError(offer({ productType: "ONE_TIME_ACTIVITY", singlePrice: "120abc" })), null);
});

test("payload: party money is strict, other offer types keep the legacy conversion", () => {
  assert.equal(buildOfferUpdatePayload(offer({ productType: "PARTY_SERVICE", singlePrice: "120,50" })).singlePrice, 120.5);
  assert.equal(buildOfferUpdatePayload(offer({ productType: "PARTY_SERVICE", singlePrice: "120abc" })).singlePrice, undefined);
  assert.equal(buildOfferUpdatePayload(offer({ productType: "ONE_TIME_ACTIVITY", singlePrice: "120,5" })).singlePrice, 120.5);
});

test("payload: package add-on and credit amounts are normalized to the server decimal", () => {
  const payload = buildOfferUpdatePayload(offer({
    productType: "PARTY_PACKAGE",
    partyPriceMode: "EXACT",
    singlePrice: "300",
    packageComponents: [
      { title: "Шары", category: "DECOR", removalPolicy: null, removalCreditByn: null, isOptional: true,
        addon: { priceDeltaByn: "15,5", durationMinutes: null, maxQuantity: 2 } },
      { title: "Торт", category: "CAKE", removalPolicy: "REMOVABLE_FIXED_CREDIT", removalCreditByn: "20,00" },
      { title: "Аквагрим", category: "OTHER", removalPolicy: null, removalCreditByn: null, isOptional: true,
        addon: { priceDeltaByn: "0.00", durationMinutes: null, maxQuantity: 1 } },
    ],
    packageComponentsBaseline: [],
  })) as { packageComponents: OfferFormData["packageComponents"] };
  const rows = payload.packageComponents!;
  assert.equal(rows[0].addon?.priceDeltaByn, "15.50");
  assert.equal(rows[1].removalCreditByn, "20.00");
  assert.equal(rows[2].addon?.priceDeltaByn, "0.00");
});

test("a package saved with a zero exact price opens as «Бесплатно»; a positive price is kept", () => {
  const load = (productType: "PARTY_PACKAGE" | "PARTY_SERVICE", priceFrom: number) => mapOfferToFormData({
    placeId: "test-place", kind: "SERVICE", productType, title: "Праздник", description: "Описание",
    coverImage: null, priceFrom, priceMode: "EXACT", priceText: null, ageMinMonths: null, ageMaxMonths: null,
    agePolicy: "UNRESTRICTED",
  } as Parameters<typeof mapOfferToFormData>[0]);
  const legacy = load("PARTY_PACKAGE", 0);
  assert.equal(legacy.partyPriceMode, "FREE");
  assert.equal(legacy.singlePrice, "");
  assert.equal(submitHasMoneyError(legacy), false);
  const paid = load("PARTY_PACKAGE", 250);
  assert.equal(paid.partyPriceMode, "EXACT");
  assert.equal(paid.singlePrice, "250");
});
