/**
 * Single strict BYN money parser shared by the client wizard and the server API.
 *
 * Accepts "120", "120,50", "120.5" (outer whitespace is trimmed). Rejects more than
 * two fractional digits, letters, signs, exponent notation, spaces or other
 * separators inside the number, leading zeros and amounts above 9 999 999,99.
 * Amounts are returned as integer kopecks: never compare or store money via
 * parseFloat. An empty value is reported as "empty" and is never treated as zero.
 */

export const MONEY_FORMAT_ERROR =
  "Сумма в формате 120 или 120,50: до двух знаков после запятой, больше нуля";

/** 9 999 999,99 BYN: fits Decimal(10,2) columns and the existing 7-digit money regexes. */
export const MONEY_MAX_KOPECKS = 999_999_999;

export type MoneyParseFailure = "empty" | "format" | "overflow" | "zero";

export type MoneyParseResult =
  | { ok: true; kopecks: number; decimal: string }
  | { ok: false; reason: MoneyParseFailure };

export type MoneyParseOptions = {
  /** Zero is valid only for an explicitly free add-on or included position. */
  allowZero?: boolean;
};

const MONEY_PATTERN = /^(0|[1-9]\d*)(?:[.,](\d{1,2}))?$/;
const MAX_INTEGER_DIGITS = 7;

export function kopecksToDecimal(kopecks: number): string {
  return `${Math.floor(kopecks / 100)}.${String(kopecks % 100).padStart(2, "0")}`;
}

export function kopecksToNumber(kopecks: number): number {
  return kopecks / 100;
}

function checkKopecks(kopecks: number, options: MoneyParseOptions): MoneyParseResult {
  if (!Number.isSafeInteger(kopecks) || kopecks < 0) return { ok: false, reason: "format" };
  if (kopecks > MONEY_MAX_KOPECKS) return { ok: false, reason: "overflow" };
  if (kopecks === 0 && !options.allowZero) return { ok: false, reason: "zero" };
  return { ok: true, kopecks, decimal: kopecksToDecimal(kopecks) };
}

export function parseMoney(
  raw: string | null | undefined,
  options: MoneyParseOptions = {},
): MoneyParseResult {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return { ok: false, reason: "empty" };
  const match = MONEY_PATTERN.exec(text);
  if (!match) return { ok: false, reason: "format" };
  const [, whole, fraction = ""] = match;
  if (whole.length > MAX_INTEGER_DIGITS) return { ok: false, reason: "overflow" };
  return checkKopecks(Number(whole) * 100 + Number(fraction.padEnd(2, "0")), options);
}

/**
 * Server-side check for an amount that already arrived as a JSON number.
 * The number must represent whole kopecks exactly (120.5 yes, 0.001 no).
 */
export function moneyNumberToKopecks(
  value: number,
  options: MoneyParseOptions = {},
): MoneyParseResult {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return { ok: false, reason: "format" };
  }
  const scaled = value * 100;
  const kopecks = Math.round(scaled);
  if (Math.abs(scaled - kopecks) > 1e-6) return { ok: false, reason: "format" };
  return checkKopecks(kopecks, options);
}

/** Message for a field: empty optional fields are not errors, everything else is. */
export function moneyFieldError(
  raw: string | null | undefined,
  options: MoneyParseOptions & { required?: boolean } = {},
): string | null {
  const result = parseMoney(raw, options);
  if (result.ok) return null;
  if (result.reason === "empty" && !options.required) return null;
  return MONEY_FORMAT_ERROR;
}
