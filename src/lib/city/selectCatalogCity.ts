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
