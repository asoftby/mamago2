import type { SeoPageEntityDiagnostics } from "@/lib/admin/seo/domain/types";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { buildArticlePublicPath, buildCityPublicPath } from "@/lib/routing/cityPaths";
import { validateStoredCanonical } from "@/lib/seo/validateStoredCanonical";

export function buildEntityDiagnostics(input: {
  entityKind: SeoPageEntityDiagnostics["entityKind"];
  entityId: string;
  title: string;
  slug: string | null;
  citySlug?: string | null;
  geoScope?: "CITY" | "REGION" | "COUNTRY" | null;
  seoCanonicalUrl: string | null;
  seoCanonicalSource?: SeoPageEntityDiagnostics["seoCanonicalSource"];
  seoRobots: string | null;
  contentStatus: string;
}): SeoPageEntityDiagnostics {
  const { entityKind, entityId, citySlug = null } = input;
  const slug = input.slug?.trim() || null;
  const urlSegment = slug ?? entityId;
  let publicPath: string;
  switch (entityKind) {
    case "event":
      publicPath = publicActivityPath(entityId, citySlug, slug);
      break;
    case "place":
      publicPath = citySlug
        ? buildCityPublicPath({ citySlug, type: "place", slug: urlSegment })
        : `/places/${urlSegment}`;
      break;
    case "offer":
      publicPath = citySlug
        ? getOfferPublicPath({ slug: urlSegment }, citySlug)
        : `/offers/${urlSegment}`;
      break;
    case "article":
      publicPath = buildArticlePublicPath({ slug: urlSegment, citySlug, geoScope: input.geoScope });
      break;
    case "route":
      publicPath = `/routes/${urlSegment}`;
      break;
  }

  const publicBase = getCanonicalPublicAppUrl();
  const missingCity = !citySlug && (
    entityKind === "place" || entityKind === "offer" ||
    (entityKind === "article" && input.geoScope === "CITY")
  );
  const absolutePublicUrl = missingCity ? null : `${publicBase}${publicPath}`;
  const usesIdInUrl = urlSegment === entityId;
  const storedCanonical = input.seoCanonicalUrl?.trim();
  const validCanonical = !storedCanonical || !!validateStoredCanonical({
    stored: storedCanonical,
    publicBase,
    expectedPath: publicPath,
  });

  const issues: string[] = [];
  if (missingCity) issues.push("Не указан город для публичного URL");
  if (!slug) {
    issues.push(input.contentStatus.startsWith("PUBLISHED")
      ? "Критично: опубликовано без slug"
      : "Slug отсутствует");
  }
  if (usesIdInUrl) issues.push("Public URL использует id вместо slug");
  if (!validCanonical) issues.push("Сохранённый canonical не совпадает с публичным URL");

  return {
    entityKind,
    entityId,
    entityTitle: input.title,
    citySlug,
    slug,
    urlSegment,
    publicPath,
    absolutePublicUrl,
    usesIdInUrl,
    canonicalIsSlugBased: !!slug && !usesIdInUrl && validCanonical && !missingCity,
    seoCanonicalSource: input.seoCanonicalSource,
    contentStatus: input.contentStatus,
    seoRobots: input.seoRobots,
    issues,
  };
}
