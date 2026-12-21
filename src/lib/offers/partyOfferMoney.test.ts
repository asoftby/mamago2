import { test } from "node:test";
import assert from "node:assert/strict";
import { MONEY_FORMAT_ERROR } from "@/lib/money/parseMoney";
import {
  PartyOfferMoneyError,
  assertPartyBookingMoney,
  assertPartyOfferPayloadMoney,
  assertPartyOfferSubmittablePrice,
  getPartyMoneyFieldErrors,
  partyMoneyToNumber,
  type PartyMoneyFormInput,
} from "./partyOfferMoney";

const form = (patch: Partial<PartyMoneyFormInput> = {}): PartyMoneyFormInput => ({
  productType: "PARTY_SERVICE",
  pricingMode: "single",
  partyPriceMode: undefined,
  singlePrice: "120",
  pricingOptions: [],
  ...patch,
});

test("main price boundaries (form)", () => {
  const cases: Array<[string, boolean]> = [
    ["0", false], ["0,001", false], ["1 000", false], ["9999999,99", true],
    ["120abc", false], ["120,50", true], ["120.5", true], ["-5", false], ["1e3", false], ["10000000", false],
  ];
  for (const [price, ok] of cases) {
    const errors = getPartyMoneyFieldErrors(form({ singlePrice: price }));
    assert.equal(Object.keys(errors).length === 0, ok, price);
    if (!ok) assert.equal(errors.singlePrice, MONEY_FORMAT_ERROR);
  }
});

test("empty main price is not zero: required on submit, allowed in a draft", () => {
  assert.equal(getPartyMoneyFieldErrors(form({ singlePrice: "" })).singlePrice, MONEY_FORMAT_ERROR);
  assert.deepEqual(getPartyMoneyFieldErrors(form({ singlePrice: "" }), { requireMain: false }), {});
  assert.equal(getPartyMoneyFieldErrors(form({ singlePrice: "0" }), { requireMain: false }).singlePrice, MONEY_FORMAT_ERROR);
  assert.equal(partyMoneyToNumber(""), undefined);
  assert.equal(partyMoneyToNumber("120abc"), undefined);
  assert.equal(partyMoneyToNumber("120,50"), 120.5);
});

test("ON_REQUEST and FREE package modes carry no number; FROM is numeric", () => {
  for (const mode of ["ON_REQUEST", "FREE"]) {
    assert.deepEqual(getPartyMoneyFieldErrors(form({ productType: "PARTY_PACKAGE", partyPriceMode: mode, singlePrice: "" })), {});
  }
  assert.equal(getPartyMoneyFieldErrors(form({ productType: "PARTY_PACKAGE", partyPriceMode: "FROM", singlePrice: "0" })).singlePrice,
    MONEY_FORMAT_ERROR);
  assert.deepEqual(getPartyMoneyFieldErrors(form({ productType: "PARTY_PACKAGE", partyPriceMode: "FROM", singlePrice: "80,5" })), {});
});

test("multiple prices: every option is a positive amount", () => {
  const errors = getPartyMoneyFieldErrors(form({
    pricingMode: "multiple",
    pricingOptions: [{ id: "a", price: "40" }, { id: "b", price: "0" }, { id: "c", price: "" }, { id: "d", price: "50", oldPrice: "6O" }],
  }), { requireMain: false });
  assert.deepEqual(Object.keys(errors).sort(), ["pricingOption:b", "pricingOption:c", "pricingOptionOld:d"]);
});

test("add-on zero only via «Бесплатно»; null keeps «По запросу»", () => {
  const rows = (priceDeltaByn: string | null) => form({
    packageComponents: [{ isOptional: true, removalPolicy: null, removalCreditByn: null, addon: { priceDeltaByn } }],
  });
  assert.deepEqual(getPartyMoneyFieldErrors(rows("0.00")), {});
  assert.deepEqual(getPartyMoneyFieldErrors(rows(null)), {});
  assert.deepEqual(getPartyMoneyFieldErrors(rows("15,50")), {});
  assert.equal(getPartyMoneyFieldErrors(rows("0"))["addon:0"], MONEY_FORMAT_ERROR);
  assert.equal(getPartyMoneyFieldErrors(rows("0,001"))["addon:0"], MONEY_FORMAT_ERROR);
  const credit = form({ packageComponents: [{ removalPolicy: "REMOVABLE_FIXED_CREDIT", removalCreditByn: "" }] });
  assert.equal(getPartyMoneyFieldErrors(credit)["removalCredit:0"], MONEY_FORMAT_ERROR);
});

test("non-party offers are untouched", () => {
  for (const productType of ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY", "CAMP", "PLACE_VISIT", null]) {
    assert.deepEqual(getPartyMoneyFieldErrors(form({ productType, singlePrice: "0" })), {}, String(productType));
    assert.doesNotThrow(() => assertPartyOfferPayloadMoney({ productType, singlePrice: 0 }));
    assert.doesNotThrow(() => assertPartyOfferSubmittablePrice({ productType, priceMode: "EXACT", priceFrom: 0 }));
  }
});

test("server payload check (draft and submit)", () => {
  const ok = (input: Parameters<typeof assertPartyOfferPayloadMoney>[0]) => assert.doesNotThrow(() => assertPartyOfferPayloadMoney(input));
  const bad = (input: Parameters<typeof assertPartyOfferPayloadMoney>[0]) => assert.throws(() => assertPartyOfferPayloadMoney(input), PartyOfferMoneyError);
  ok({ productType: "PARTY_SERVICE", singlePrice: 120.5 });
  ok({ productType: "PARTY_SERVICE", singlePrice: 9_999_999.99 });
  ok({ productType: "PARTY_SERVICE" });
  bad({ productType: "PARTY_SERVICE", singlePrice: 0 });
  bad({ productType: "PARTY_SERVICE", singlePrice: 0.001 });
  bad({ productType: "PARTY_SERVICE", singlePrice: 10_000_000 });
  bad({ productType: "PARTY_PACKAGE", partyPriceMode: "FROM", singlePrice: 0 });
  ok({ productType: "PARTY_PACKAGE", partyPriceMode: "ON_REQUEST", singlePrice: 0 });
  bad({ productType: "PARTY_PACKAGE", pricingOptions: [{ price: 40 }, { price: 0 }] });
  bad({ productType: "PARTY_PACKAGE", pricingOptions: [{ price: 40, oldPrice: 0.005 }] });
});

test("server submit check: numeric modes need a positive price", () => {
  const bad = (input: Parameters<typeof assertPartyOfferSubmittablePrice>[0]) =>
    assert.throws(() => assertPartyOfferSubmittablePrice(input), PartyOfferMoneyError);
  bad({ productType: "PARTY_SERVICE", priceMode: "EXACT", priceFrom: null });
  bad({ productType: "PARTY_SERVICE", priceMode: "EXACT", priceFrom: 0 });
  bad({ productType: "PARTY_PACKAGE", priceMode: "FROM", priceFrom: 0.001 });
  bad({ productType: "PARTY_PACKAGE", priceMode: "RANGE", priceFrom: 10, priceItems: [{ price: 10 }, { price: 0 }] });
  bad({ productType: "PARTY_PACKAGE", priceMode: "RANGE", priceFrom: null, priceItems: null });
  assert.doesNotThrow(() => assertPartyOfferSubmittablePrice({ productType: "PARTY_PACKAGE", priceMode: "ON_REQUEST", priceFrom: null }));
  assert.doesNotThrow(() => assertPartyOfferSubmittablePrice({ productType: "PARTY_PACKAGE", priceMode: "FREE", priceFrom: 0 }));
  assert.doesNotThrow(() => assertPartyOfferSubmittablePrice({ productType: "PARTY_SERVICE", priceMode: "EXACT", priceFrom: 120.5 }));
});

test("booking-services amounts of a party offer", () => {
  assert.doesNotThrow(() => assertPartyBookingMoney({ productType: "PARTY_SERVICE", basePriceByn: null }));
  assert.doesNotThrow(() => assertPartyBookingMoney({ productType: "PARTY_SERVICE", basePriceByn: "150.00", extensionHourPriceByn: "30.00" }));
  assert.throws(() => assertPartyBookingMoney({ productType: "PARTY_SERVICE", basePriceByn: "0" }), PartyOfferMoneyError);
  assert.throws(() => assertPartyBookingMoney({ productType: "PARTY_PACKAGE", basePriceByn: "10", extensionHourPriceByn: "0.00" }), PartyOfferMoneyError);
  assert.doesNotThrow(() => assertPartyBookingMoney({ productType: "REGULAR_ACTIVITY", basePriceByn: "0" }));
});

test("NEXT_PUBLIC_PARTY_STRICT_MONEY=false switches the strict rules off (DEV testing)", () => {
  const previous = process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY;
  try {
    process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY = "false";
    assert.deepEqual(getPartyMoneyFieldErrors(form({ singlePrice: "0" })), {});
    assert.doesNotThrow(() => assertPartyOfferPayloadMoney({ productType: "PARTY_SERVICE", singlePrice: 0 }));
    assert.doesNotThrow(() => assertPartyOfferSubmittablePrice({ productType: "PARTY_SERVICE", priceMode: "EXACT", priceFrom: 0 }));
    assert.doesNotThrow(() => assertPartyBookingMoney({ productType: "PARTY_SERVICE", basePriceByn: "0" }));
    process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY = "true";
    assert.equal(getPartyMoneyFieldErrors(form({ singlePrice: "0" })).singlePrice, MONEY_FORMAT_ERROR);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY;
    else process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY = previous;
  }
});
