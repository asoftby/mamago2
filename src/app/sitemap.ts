import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import { listEventLandingSitemapEntries } from "@/server/discovery/eventLandingSitemap";
import type { MetadataRoute } from "next";
import { archivedEventSeoWhere } from "@/server/services/events/eventSeoHistory";
import prisma from "@/lib/prisma";
import { isGlobalNoindexEnabled } from "@/lib/seo/globalNoindex";
import { getBaseUrl, buildCityPublicPath } from "@/lib/routing/cityPaths";
import {
  getPublicPublishedPlaceWhere,
  getReleaseScopedPublicOfferWhere,
  getPublicActivityDetailWhere,
  getPublicListingActivityWhere,
  getPublicPublishedArticleWhere,
  getPublicRouteIndexWhere,
} from "@/server/public/publicContentVisibility";
import { ActivityType, EventCategoryPublicationType } from "@prisma/client";
import { resolvePlaceCanonicalUrl } from "@/lib/seo/resolvePlaceCanonicalUrl";
import { resolveOfferCanonicalUrl } from "@/lib/seo/resolveOfferCanonicalUrl";
import { resolveRouteCanonicalUrl } from "@/lib/seo/resolveRouteCanonicalUrl";
import { resolveArticleCanonicalUrl } from "@/lib/seo/resolveArticleCanonicalUrl";
import { resolveEventCanonicalUrl } from "@/lib/seo/resolveEventCanonicalUrl";
import { resolveCanonicalCitySlugForEvent } from "@/lib/business/eventPublicLink";
import { DEFAULT_CITY_SLUG } from "@/lib/city/resolveCityContext";
import { eventCategoryHubPath } from "@/lib/seo/eventCategoryHub";
import { listDiscoveryClassChips } from "@/server/discovery/classChips";
import { countPublicClassesCategory } from "@/server/discovery/classesCategoryCount";
import { shouldIndexTagPage } from "@/lib/seo/discoveryTagIndexing";
import { isPublicReleaseFeatureEnabled } from "@/lib/release/publicReleaseScope";
import { releaseSectionSitemapEntries } from "@/lib/seo/releaseSectionSeo";

export const dynamic = "force-dynamic";

export function hasNoindexRobots(seoRobots: string | null | undefined): boolean {
  if (!seoRobots) return false;
  return seoRobots
    .toLowerCase()
    .split(",")
    .map((part) => part.trim())
    .includes("noindex");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (isGlobalNoindexEnabled()) return [];

  const baseUrl = getBaseUrl("BY");
  // AUDIT-XR-19: features outside the first public release are not advertised.
  const classesPublic = isPublicReleaseFeatureEnabled("classes");
  const placesCatalogPublic = isPublicReleaseFeatureEnabled("placesCatalog");
  const entries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/routes`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${baseUrl}/blog`, changeFrequency: "daily", priority: 0.6 },
  ];

  try {
    const [cities, tags, categories, articlesForHubs, categoryEvents] = await Promise.all([
      prisma.city.findMany({
        where: { isActive: true, isLegacyNonCity: false },
        select: { id: true, slug: true, regionId: true, updatedAt: true, country: { select: { isoCode: true } } },
        orderBy: { name: "asc" },
        take: 50,
      }),
      prisma.discoveryTag.findMany({
        where: { isActive: true, reviewStatus: "APPROVED" },
        select: { id: true, slug: true, updatedAt: true, indexingMode: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.eventCategory.findMany({
        where: { isActive: true, archivedAt: null },
        select: { id: true, slug: true, updatedAt: true, publicationType: true },
        orderBy: { nameRu: "asc" },
      }),
      prisma.article.findMany({
        where: {
          ...getPublicPublishedArticleWhere(),
          noindex: false,
          slug: { not: null },
          publishedAt: { not: null },
        },
        select: {
          geoScope: true,
          cityId: true,
          regionId: true,
          categoryId: true,
          seoRobots: true,
          additionalCategoryLinks: { select: { categoryId: true } },
          tags: {
            where: { isActive: true },
            select: { id: true },
          },
          additionalGeographyTargets: {
            select: { type: true, cityId: true, regionId: true },
          },
        },
      }),
      prisma.activity.findMany({
        where: {
          type: ActivityType.EVENT,
          eventCategoryId: { not: null },
          ...getPublicListingActivityWhere(),
        },
        select: {
          eventCategoryId: true,
          cityId: true,
          place: { select: { cityId: true } },
          venue: { select: { cityId: true } },
        },
      }),
    ]);

    try {
      const landingCities = cities.filter((city) => city.country.isoCode === "BY" && city.slug !== "belarus");
      entries.push(...await listEventLandingSitemapEntries(landingCities, baseUrl));
    } catch (error) {
      console.warn("[sitemap] event landing query failed:", error);
    }

    const eligibleTagArticleCounts = new Map<string, number>();
    const populatedArticleCategoryHubs = new Set<string>();
    for (const article of articlesForHubs) {
      if (hasNoindexRobots(article.seoRobots)) continue;
      for (const city of cities) {
        const matchesCity =
          article.geoScope === "COUNTRY" ||
          (article.geoScope === "CITY" && article.cityId === city.id) ||
          (article.geoScope === "REGION" && Boolean(city.regionId) && article.regionId === city.regionId) ||
          article.additionalGeographyTargets.some(
            (target) =>
              (target.type === "CITY" && target.cityId === city.id) ||
              (target.type === "REGION" && Boolean(city.regionId) && target.regionId === city.regionId),
          );
        if (!matchesCity) continue;
        for (const tag of article.tags) {
          const key = `${city.id}:${tag.id}`;
          eligibleTagArticleCounts.set(key, (eligibleTagArticleCounts.get(key) ?? 0) + 1);
        }
        if (article.categoryId) populatedArticleCategoryHubs.add(`${city.id}:${article.categoryId}`);
        for (const link of article.additionalCategoryLinks) {
          populatedArticleCategoryHubs.add(`${city.id}:${link.categoryId}`);
        }
      }
    }

    const populatedEventCategoryHubs = new Set<string>();
    for (const event of categoryEvents) {
      if (!event.eventCategoryId) continue;
      const eventCityIds = new Set(
        [event.cityId, event.place?.cityId, event.venue?.cityId].filter(
          (value): value is string => Boolean(value),
        ),
      );
      for (const cityId of eventCityIds) {
        populatedEventCategoryHubs.add(`${cityId}:${event.eventCategoryId}`);
      }
    }

    for (const city of cities) {
      entries.push({
        url: `${baseUrl}${buildCityPublicPath({ citySlug: city.slug, type: "hub" })}`,
        lastModified: city.updatedAt,
        changeFrequency: "daily",
        priority: city.slug === DEFAULT_CITY_SLUG ? 1 : 0.9,
      });
      entries.push({
        url: `${baseUrl}${buildCityPublicPath({ citySlug: city.slug, type: "events" })}`,
        lastModified: city.updatedAt,
        changeFrequency: "daily",
        priority: 0.8,
      });
      for (const section of releaseSectionSitemapEntries(city.slug)) {
        entries.push({
          url: `${baseUrl}${section.path}`,
          lastModified: city.updatedAt,
          changeFrequency: "weekly",
          priority: section.priority,
        });
      }
      entries.push({
        url: `${baseUrl}${buildCityPublicPath({ citySlug: city.slug, type: "routes" })}`,
        lastModified: city.updatedAt,
        changeFrequency: "weekly",
        priority: 0.5,
      });
      entries.push({
        url: `${baseUrl}${buildCityPublicPath({ citySlug: city.slug, type: "journal" })}`,
        lastModified: city.updatedAt,
        changeFrequency: "daily",
        priority: 0.6,
      });

      for (const category of categories) {
        if (
          category.publicationType === EventCategoryPublicationType.EVENT &&
          populatedEventCategoryHubs.has(`${city.id}:${category.id}`)
        ) {
          entries.push({
            url: `${baseUrl}${eventCategoryHubPath(city.slug, category.slug)}`,
            lastModified: category.updatedAt,
            changeFrequency: "daily",
            priority: 0.75,
          });
        }
        if (
          category.publicationType === EventCategoryPublicationType.ARTICLE &&
          populatedArticleCategoryHubs.has(`${city.id}:${category.id}`)
        ) {
          entries.push({
            url: `${baseUrl}/${city.slug}/blog/category/${category.slug}`,
            lastModified: category.updatedAt,
            changeFrequency: "weekly",
            priority: 0.7,
          });
        }
      }

      for (const tag of tags) {
        if (!shouldIndexTagPage(tag.indexingMode, eligibleTagArticleCounts.get(`${city.id}:${tag.id}`) ?? 0)) continue;
        entries.push({
          url: `${baseUrl}${buildCityPublicPath({ citySlug: city.slug, type: "tag", slug: tag.slug })}`,
          lastModified: tag.updatedAt,
          changeFrequency: "weekly",
          priority: 0.7,
        });
      }
    }
  } catch (error) {
    console.warn("[sitemap] city/tag/category query failed, skipping city discovery hubs:", error);
  }

  // Only publish class category hubs with at least one visible offer.
  if (classesPublic) try {
    const [cities, chips] = await Promise.all([
      prisma.city.findMany({
        where: { isActive: true, isLegacyNonCity: false },
        select: { id: true, slug: true, updatedAt: true },
        take: 50,
      }),
      listDiscoveryClassChips(),
    ]);
    const candidates = cities.flatMap((city) =>
      chips.filter((chip) => chip.isActive && chip.slug !== "all").map((chip) => ({ city, chip })),
    );
    // Bound the number of concurrent database queries during sitemap generation.
    for (let offset = 0; offset < candidates.length; offset += 5) {
      const batch = candidates.slice(offset, offset + 5);
      const populated = await Promise.all(batch.map(async ({ city, chip }) => {
        try {
          return (await countPublicClassesCategory(city.id, city.slug, chip.slug)) > 0
            ? { city, chip }
            : null;
        } catch (error) {
          console.warn("[sitemap] class category count failed:", city.slug, chip.slug, error);
          return null;
        }
      }));
      for (const item of populated) {
        if (!item) continue;
        entries.push({
          url: `${baseUrl}/${item.city.slug}/classes/${encodeURIComponent(item.chip.slug)}`,
          lastModified: item.city.updatedAt,
          changeFrequency: "weekly",
          priority: 0.65,
        });
      }
    }
  } catch (error) {
    console.warn("[sitemap] classes category sitemap failed:", error);
  }

  if (placesCatalogPublic) try {
    const places = await prisma.place.findMany({
      where: {
        AND: [getPublicPublishedPlaceWhere(), { OR: [{ cityId: null }, { city: { isActive: true } }] }],
      },
      select: { id: true, slug: true, seoCanonicalUrl: true, updatedAt: true, seoRobots: true, city: { select: { slug: true } } },
    });
    for (const place of places) {
      if (hasNoindexRobots(place.seoRobots) || !place.city?.slug) continue;
      entries.push({
        url: resolvePlaceCanonicalUrl({
          seoCanonicalUrl: place.seoCanonicalUrl,
          citySlug: place.city.slug,
          slug: place.slug,
          id: place.id,
          publicBase: baseUrl,
        }),
        lastModified: place.updatedAt,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  } catch (error) {
    console.warn("[sitemap] places query failed, skipping:", error);
  }

  try {
    const offers = await prisma.offer.findMany({
      where: {
        AND: [
          getReleaseScopedPublicOfferWhere(),
          { OR: [{ placeId: null }, { place: { OR: [{ cityId: null }, { city: { isActive: true } }] } }] },
        ],
      },
      select: {
        id: true,
        slug: true,
        seoCanonicalUrl: true,
        updatedAt: true,
        seoRobots: true,
        kind: true,
        campProgramType: true,
        productType: true,
        classFormat: true,
        place: { select: { city: { select: { slug: true } } } },
      },
    });
    for (const offer of offers) {
      const offerCitySlug = offerPublicCitySlug(offer);
      if (hasNoindexRobots(offer.seoRobots) || !offerCitySlug) continue;
      entries.push({
        url: resolveOfferCanonicalUrl({
          seoCanonicalUrl: offer.seoCanonicalUrl,
          slug: offer.slug,
          citySlug: offerCitySlug,
          publicBase: baseUrl,
        }),
        lastModified: offer.updatedAt,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  } catch (error) {
    console.warn("[sitemap] offers query failed, skipping:", error);
  }

  try {
    const routes = await prisma.route.findMany({
      where: getPublicRouteIndexWhere(),
      select: { id: true, slug: true, seoCanonicalUrl: true, updatedAt: true, seoRobots: true },
    });
    for (const route of routes) {
      if (hasNoindexRobots(route.seoRobots)) continue;
      entries.push({
        url: resolveRouteCanonicalUrl({
          seoCanonicalUrl: route.seoCanonicalUrl,
          slug: route.slug,
          id: route.id,
          publicBase: baseUrl,
        }),
        lastModified: route.updatedAt,
        changeFrequency: "monthly",
        priority: 0.6,
      });
    }
  } catch (error) {
    console.warn("[sitemap] routes query failed, skipping:", error);
  }

  try {
    const articles = await prisma.article.findMany({
      where: {
        ...getPublicPublishedArticleWhere(),
        noindex: false,
        OR: [{ cityId: null }, { city: { isActive: true } }],
      },
      select: {
        id: true,
        slug: true,
        seoCanonicalUrl: true,
        seoRobots: true,
        geoScope: true,
        updatedAt: true,
        city: { select: { slug: true } },
      },
    });
    for (const article of articles) {
      if (hasNoindexRobots(article.seoRobots)) continue;
      const seg = article.slug?.trim() || article.id;
      entries.push({
        url: resolveArticleCanonicalUrl({
          seoCanonicalUrl: article.seoCanonicalUrl,
          slug: seg,
          geoScope: article.geoScope,
          citySlug: article.city?.slug ?? null,
          publicBase: baseUrl,
        }),
        lastModified: article.updatedAt,
        changeFrequency: "monthly",
        priority: 0.7,
      });
    }
  } catch (error) {
    console.warn("[sitemap] articles query failed, skipping:", error);
  }

  try {
    const events = await prisma.activity.findMany({
      where: { type: ActivityType.EVENT, ...getPublicActivityDetailWhere() },
      select: {
        id: true,
        slug: true,
        seoCanonicalUrl: true,
        cityId: true,
        updatedAt: true,
        seoRobots: true,
        place: { select: { city: { select: { slug: true } } } },
        venue: { select: { cityId: true } },
      },
    });
    const cityIds = Array.from(
      new Set(
        events
          .flatMap((event) => [event.cityId, event.venue?.cityId])
          .filter((value): value is string => typeof value === "string" && value.length > 0),
      ),
    );
    const cityRows = cityIds.length > 0
      ? await prisma.city.findMany({
          where: { id: { in: cityIds } },
          select: { id: true, slug: true, isActive: true },
        })
      : [];
    const citySlugById = new Map(cityRows.map((row) => [row.id, row.slug]));
    const inactiveCitySlugs = new Set(cityRows.filter((row) => !row.isActive).map((row) => row.slug));

    for (const event of events) {
      if (hasNoindexRobots(event.seoRobots)) continue;
      const citySlug = resolveCanonicalCitySlugForEvent({
        activityCitySlug: event.cityId ? citySlugById.get(event.cityId) ?? null : null,
        placeCitySlug: event.place?.city?.slug ?? null,
        venueCitySlug: event.venue?.cityId ? citySlugById.get(event.venue.cityId) ?? null : null,
      });
      if (inactiveCitySlugs.has(citySlug)) continue;
      entries.push({
        url: resolveEventCanonicalUrl({
          seoCanonicalUrl: event.seoCanonicalUrl,
          citySlug,
          slug: event.slug,
          id: event.id,
          publicBase: baseUrl,
        }),
        lastModified: event.updatedAt,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
  } catch (error) {
    console.warn("[sitemap] events query failed, skipping:", error);
  }

  try {
    const archived = await prisma.eventSeoArchive.findMany({
      where: archivedEventSeoWhere(),
      select: { citySlug: true, slug: true, seoRobots: true, archivedAt: true },
    });
    const archiveCities = await prisma.city.findMany({ where: { slug: { in: [...new Set(archived.map(event=>event.citySlug))] }, isActive: true, isLegacyNonCity: false, country: { isoCode: "BY" } }, select: { slug: true } });
    const activeSlugs = new Set(archiveCities.map(city => city.slug));
    const present = new Set(entries.map(entry => entry.url));
    for (const event of archived) {
      if (hasNoindexRobots(event.seoRobots) || !activeSlugs.has(event.citySlug)) continue;
      const url = `${baseUrl}/${event.citySlug}/events/${event.slug}`;
      if (present.has(url)) continue;
      entries.push({ url, lastModified: event.archivedAt, changeFrequency: "monthly", priority: 0.3 });
      present.add(url);
    }
  } catch (error) {
    console.warn("[sitemap] archived event history query failed:", error);
  }
  return entries;
}
