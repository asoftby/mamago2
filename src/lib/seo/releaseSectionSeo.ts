import { isCityPathSegment, isPublicReleaseFeatureEnabled } from "@/lib/release/publicReleaseScope";

type Env = Record<string, string | undefined>;

/**
 * SEO policy for the deferred sections (AUDIT LX-11, decision D5):
 * - «Занятия»: `/{city}/classes` is the only canonical listing.
 *   `/{city}/programs` answers 301 → `/{city}/classes` (query preserved).
 *   Legacy program detail pages `/{city}/programs/{slug}` render Activity
 *   records that have no `/classes` equivalent, so they are left as they are.
 * - «Праздники»: `/{city}/birthday` is indexable and listed in the sitemap
 *   once ENABLE_PUBLIC_BIRTHDAY is on. The builder stays noindex.
 * - Disabled sections answer a real 404 from the proxy and are absent from
 *   the sitemap. robots.txt does not Disallow them on purpose: crawlers must
 *   be able to see the 404 to drop URLs indexed before a kill switch.
 */
const LEGACY_PROGRAMS_LISTING = /^\/([a-z0-9][a-z0-9-]*)\/programs\/?$/u;

export function resolveLegacyProgramsListingRedirect(pathname: string): string | null {
  const match = LEGACY_PROGRAMS_LISTING.exec(pathname);
  return match && isCityPathSegment(match[1]) ? `/${match[1]}/classes` : null;
}

export type ReleaseSectionSitemapEntry = { path: string; priority: number };

export function releaseSectionSitemapEntries(citySlug: string, env: Env = process.env): ReleaseSectionSitemapEntry[] {
  const entries: ReleaseSectionSitemapEntry[] = [];
  if (isPublicReleaseFeatureEnabled("classes", env)) entries.push({ path: `/${citySlug}/classes`, priority: 0.6 });
  if (isPublicReleaseFeatureEnabled("birthday", env)) entries.push({ path: `/${citySlug}/birthday`, priority: 0.6 });
  return entries;
}
