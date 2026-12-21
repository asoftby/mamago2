import {
  MONEY_FORMAT_ERROR,
  moneyNumberToKopecks,
  parseMoney,
  type MoneyParseResult,
} from "@/lib/money/parseMoney";
import { isPartyProductType } from "@/lib/birthday/partyOfferCta";

/**
 * Money rules of the party offer wizard (PARTY_SERVICE / PARTY_PACKAGE), shared by
 * the client form and the business offer API so both enforce the same contract:
 * - the main price is strictly positive; ON_REQUEST and FREE package modes carry no number;
 * - an empty price is "not set", never zero;
 * - zero is valid only for an add-on explicitly marked «Бесплатно» (stored as "0.00").
 * Other offer types (classes, camps, events) keep their existing price behaviour.
 */

export { isPartyProductType };

/**
 * Kill switch for DEV testing: NEXT_PUBLIC_PARTY_STRICT_MONEY=false turns the strict party
 * money rules off on client and server (legacy behaviour). Unset or any other value: on.
 * Read directly so Next.js inlines it into the client bundle.
 */
export function isPartyStrictMoneyEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PARTY_STRICT_MONEY?.trim().toLowerCase() !== "false";
}

/** Party offer with the strict money contract switched on. */
export function usesPartyStrictMoney(productType: string | null | undefined): boolean {
  return isPartyProductType(productType) && isPartyStrictMoneyEnabled();
}

export const PARTY_FREE_ADDON_PRICE = "0.00";

/** True when the main single price must be a positive number. */
export function partyMainPriceIsNumeric(
  productType: string | null | undefined,
  partyPriceMode: string | null | undefined,
): boolean {
  return !(productType === "PARTY_PACKAGE" && (partyPriceMode === "ON_REQUEST" || partyPriceMode === "FREE"));
}

/** Add-on price toggle «Бесплатно»: the canonical stored zero, not an arbitrary typed 0. */
export function isFreeAddonPrice(value: string | null | undefined): boolean {
  return value === PARTY_FREE_ADDON_PRICE;
}

export type PartyMoneyFormInput = {
  productType: string | null;
  pricingMode: "single" | "multiple" | null | undefined;
  partyPriceMode?: string | null;
  singlePrice: string;
  pricingOptions: ReadonlyArray<{ id: string; price: string; oldPrice?: string }>;
  packageComponents?: ReadonlyArray<{
    isOptional?: true;
    removalPolicy: string | null;
    removalCreditByn: string | null;
    addon?: { priceDeltaByn: string | null };
  }>;
};

export type PartyMoneyFieldErrors = Record<string, string>;

export const partyMoneyFieldKey = {
  singlePrice: "singlePrice",
  option: (id: string) => `pricingOption:${id}`,
  oldPrice: (id: string) => `pricingOptionOld:${id}`,
  addon: (index: number) => `addon:${index}`,
  removalCredit: (index: number) => `removalCredit:${index}`,
} as const;

/**
 * Field-level money errors of the party wizard form. `requireMain` adds "missing
 * main price" errors (submit); without it only malformed non-empty values fail (draft).
 */
export function getPartyMoneyFieldErrors(
  data: PartyMoneyFormInput,
  { requireMain = true }: { requireMain?: boolean } = {},
): PartyMoneyFieldErrors {
  const errors: PartyMoneyFieldErrors = {};
  if (!usesPartyStrictMoney(data.productType)) return errors;
  const check = (key: string, raw: string | null | undefined, required: boolean) => {
    const result = parseMoney(raw);
    if (result.ok || (result.reason === "empty" && !required)) return;
    errors[key] = MONEY_FORMAT_ERROR;
  };

  if (data.pricingMode === "single" && partyMainPriceIsNumeric(data.productType, data.partyPriceMode)) {
    check(partyMoneyFieldKey.singlePrice, data.singlePrice, requireMain);
  }
  if (data.pricingMode === "multiple") {
    for (const option of data.pricingOptions) {
      // An added price option needs its amount even in a draft: the API row has no "empty" price.
      check(partyMoneyFieldKey.option(option.id), option.price, true);
      check(partyMoneyFieldKey.oldPrice(option.id), option.oldPrice, false);
    }
  }
  data.packageComponents?.forEach((row, index) => {
    const addonPrice = row.addon?.priceDeltaByn;
    // null keeps the existing «По запросу» add-on; zero only through «Бесплатно».
    if (row.isOptional && row.addon && addonPrice != null && !isFreeAddonPrice(addonPrice)) {
      check(partyMoneyFieldKey.addon(index), addonPrice, false);
    }
    if (row.removalPolicy === "REMOVABLE_FIXED_CREDIT") {
      check(partyMoneyFieldKey.removalCredit(index), row.removalCreditByn, true);
    }
  });
  return errors;
}

/** Strict client conversion for the API payload; invalid input never becomes a number. */
export function partyMoneyToNumber(raw: string | null | undefined): number | undefined {
  const result = parseMoney(raw);
  return result.ok ? result.kopecks / 100 : undefined;
}

export class PartyOfferMoneyError extends Error {
  readonly code = "INVALID_PARTY_PRICE";
  constructor() {
    super(MONEY_FORMAT_ERROR);
    this.name = "PartyOfferMoneyError";
  }
}

const positive = (value: number): MoneyParseResult => moneyNumberToKopecks(value);

/**
 * Server check of the money values a party offer request carries (draft save and
 * submit alike). Throws PartyOfferMoneyError on the first invalid amount.
 */
export function assertPartyOfferPayloadMoney(input: {
  productType: string | null | undefined;
  singlePrice?: number;
  partyPriceMode?: string | null;
  pricingOptions?: ReadonlyArray<{ price: number; oldPrice?: number }>;
}): void {
  if (!usesPartyStrictMoney(input.productType)) return;
  const numericMain = partyMainPriceIsNumeric(input.productType, input.partyPriceMode);
  if (input.singlePrice !== undefined && numericMain && !positive(input.singlePrice).ok) {
    throw new PartyOfferMoneyError();
  }
  for (const option of input.pricingOptions ?? []) {
    if (!positive(option.price).ok) throw new PartyOfferMoneyError();
    if (option.oldPrice !== undefined && !positive(option.oldPrice).ok) throw new PartyOfferMoneyError();
  }
}

/**
 * Server check of the resulting price when a party offer goes to moderation or is
 * published: a numeric price mode needs a valid positive amount, never an empty one.
 */
export function assertPartyOfferSubmittablePrice(input: {
  productType: string | null | undefined;
  priceMode: string | null | undefined;
  priceFrom: number | null | undefined;
  priceItems?: unknown;
}): void {
  if (!usesPartyStrictMoney(input.productType)) return;
  if (input.priceMode === "EXACT" || input.priceMode === "FROM") {
    if (input.priceFrom == null || !positive(input.priceFrom).ok) throw new PartyOfferMoneyError();
  }
  if (input.priceMode === "RANGE") {
    const items = Array.isArray(input.priceItems) ? input.priceItems : [];
    if (items.length === 0) throw new PartyOfferMoneyError();
    for (const item of items) {
      const price = item && typeof item === "object" ? (item as { price?: unknown }).price : undefined;
      if (typeof price !== "number" || !positive(price).ok) throw new PartyOfferMoneyError();
    }
  }
}

/** booking-services amounts of a party offer: base and hourly extension rate are positive when set. */
export function assertPartyBookingMoney(input: {
  productType: string | null | undefined;
  basePriceByn: string | null;
  extensionHourPriceByn?: string | null;
}): void {
  if (!usesPartyStrictMoney(input.productType)) return;
  for (const value of [input.basePriceByn, input.extensionHourPriceByn ?? null]) {
    if (value !== null && !parseMoney(value).ok) throw new PartyOfferMoneyError();
  }
}
