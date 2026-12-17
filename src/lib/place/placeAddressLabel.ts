import { extractStreetName } from "@/lib/slug/slugUtils";

/**
 * Подпись адреса места для админ-превью (редактор статьи / Breaking News).
 * Приоритет: человекочитаемый адрес → «Адрес не указан».
 *
 * Точка, выбранная на карте без Google Maps, сохраняется как `Координаты: <lat>, <lng>`,
 * а `shortAddress` из неё получался обрезанным «Координаты:». Такие значения — не адрес.
 */
export const PLACE_ADDRESS_MISSING_LABEL = "Адрес не указан";

const COORDINATE_PLACEHOLDER_RE = /^\s*координаты\s*:?\s*(?:-?\d+(?:[.,]\d+)?\s*[,;\s]?\s*){0,2}$/i;
const BARE_COORDINATES_RE = /^\s*-?\d+(?:[.,]\d+)?\s*[,;]\s*-?\d+(?:[.,]\d+)?\s*$/;

/** true — строка пустая или это заглушка с координатами, а не реальный адрес. */
export function isCoordinatePlaceholderAddress(value: string | null | undefined): boolean {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return true;
  return COORDINATE_PLACEHOLDER_RE.test(text) || BARE_COORDINATES_RE.test(text);
}

/** Return only a readable address, preserving the caller's priority order. */
export function pickReadableAddress(...values: (string | null | undefined)[]): string | null {
  for (const candidate of values) {
    if (!isCoordinatePlaceholderAddress(candidate)) return candidate!.trim();
  }
  return null;
}

/** The wizard writes both fields for a confirmed manual address. Keep its full text. */
export function pickConfirmedManualAddress(customAddress?: string | null, formattedAddr?: string | null): string | null {
  const manual = pickReadableAddress(customAddress);
  return manual && manual === pickReadableAddress(formattedAddr) ? manual : null;
}

export function resolvePlaceAddressLabel(input: {
  shortAddress?: string | null;
  formattedAddr?: string | null;
  lat?: number | null;
  lng?: number | null;
}): string {
  return pickReadableAddress(input.shortAddress, input.formattedAddr) ?? PLACE_ADDRESS_MISSING_LABEL;
}

/**
 * Единая точка получения Place.shortAddress из адреса. Заглушка «Координаты: lat, lng»
 * (точка с карты без геокодера) — не адрес, улицу из неё не извлекаем.
 */
export function deriveShortAddress(address: string | null | undefined): string | null {
  if (isCoordinatePlaceholderAddress(address)) return null;
  return extractStreetName(address ?? "");
}
