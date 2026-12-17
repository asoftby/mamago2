import type { DiscoveryFilters } from "@/features/filters/discovery/discoveryFilterParams";
import { writeTerritoryCookieClient } from "../territory/territoryCookie";

/** Explicit header choice only. Deep links must never overwrite this preference. */
export function selectCatalogCity(
  slug: string,
  href: string | undefined,
  push: (url: string, options?: { scroll: boolean }) => void,
  remember?: (slug: string) => void,
) {
  writeTerritoryCookieClient(slug);
  remember?.(slug);
  if (href) push(href, { scroll: false });
  else push(`/${slug}`);
}

/** A district or metro ID belongs to one city. Keep the rest of the pending search. */
export function citySwitchFilters(draft: DiscoveryFilters, changed: boolean): DiscoveryFilters {
  return changed ? { ...draft, metro: null, district: null, nearby: false } : draft;
}
