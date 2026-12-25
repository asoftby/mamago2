import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
export function formatSearchAddress(
  address: string | null | undefined,
  cityName: string | null | undefined,
): string | null {
  return publicAddress(address, cityName) || null;
}

/** Search snippets show the youngest selected age, never a category enumeration. */
export function formatSearchAgeFromTags(tags: string[] | null | undefined): string | null {
  const years = (tags ?? []).flatMap((tag) => {
    const match = tag.trim().match(/^(\d+)\s*(?:[-–]\s*\d+|\+)$/);
    return match ? [Number(match[1])] : [];
  });
  return years.length ? `${Math.min(...years)}+` : null;
}
