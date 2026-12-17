import { CITY_NOMINATIVE } from "@/lib/city/cityDisplayNames";
import { pickReadableAddress } from "@/lib/place/placeAddressLabel";

const cities = new Map(Object.values(CITY_NOMINATIVE).map(name => [name.toLowerCase(), name]));
const street = /^(?:ул\.|улица\s|пр\.|просп\.|проспект\s|пр-т\s|пер\.|переулок\s|пл\.|площадь\s|б-р\s|бульвар\s|наб\.|набережная\s|ш\.|шоссе\s|проезд\s|тракт\s)/i;
const cityMarker = /^(?:[гГ]\.\s*|[Гг]ород\s+)/;

/** Presentation only. Preserve directions, building identifiers and unstructured landmarks. */
export function formatVenueAddressForPublicDisplay(raw?: string | null, cityName?: string | null): string {
  const parts = (pickReadableAddress(raw) ?? "").split(",")
    .map(p => p.trim().replace(/^[Уу]л\.\s*(?=г\.)/, "").replace(/^\d{6}\s+|\s+\d{6}$/g, "").trim())
    .filter(p => p && !/^(?:\d{5,6}|(?:республика )?беларусь|белоруссия|(?:republic of )?belarus|.+\s(?:область|вобласць|край))$/i.test(p));
  const supplied = cityName?.trim().replace(cityMarker, "");
  const marked = parts.find(p => cityMarker.test(p))?.replace(cityMarker, "");
  const known = parts.map(p => cities.get(p.toLowerCase())).find(Boolean);
  const city = supplied || marked || known;
  const result = city ? ["г." + city] : [];
  for (const part of parts) {
    if (city && part.replace(cityMarker, "").toLowerCase() === city.toLowerCase()) continue;
    if (!street.test(part)) {
      result.push(part);
      continue;
    }
    const label = part.replace(/^(?:ул\.\s*|улица\s+)/i, "ул.")
      .replace(/^просп\.\s*/i, "пр-т ");
    result.push(label.replace(/^(.+\S)\s+(\d{1,4}[а-яёa-z]?(?:[/-]\d+[а-яёa-z]?)?)(?=\s*(?:$|\())/i, "$1, $2"));
  }
  return result.join(", ");
}
