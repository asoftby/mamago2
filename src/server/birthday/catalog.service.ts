import { loadBookableOfferIds } from "@/server/offers/bookableOffers.service";
import prisma from "@/lib/prisma";
import { stripHtml } from "@/lib/search/sanitizeSearchText";
import { getPlaceRatingSummaries } from "@/lib/place/placeRatingSummary";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getPublicBirthdayOfferWhere } from "./birthdayOfferVisibility";
import { packageAddonSelect, projectPackageAddons } from "./packageAddonCatalog";
import { extractPartyDetails, programSteps, publicPriceFrom, type BirthdayCatalogItem } from "@/features/birthday/builder/lib/realCatalog";

// Bounded first page only: UI-specific age, guest, budget and location filters
// run later in the builder. A 100-row cap could hide relevant offers before that.
const BIRTHDAY_CATALOG_CAP = 500;

/** Real published offers with approved birthday placement only. No mock results. */
export async function getPublicBirthdayCatalog(citySlug: string, limit = BIRTHDAY_CATALOG_CAP): Promise<BirthdayCatalogItem[] | null> {
  const city = await findCityBySlug(citySlug, { select: { id: true }, isActive: true });
  if (!city) return null;
  const offers = await prisma.offer.findMany({
    where: getPublicBirthdayOfferWhere(city.id),
    select: {
      id: true, slug: true, title: true, productType: true, category: true,
      placeId: true, coverImage: true, priceFrom: true, priceMode: true, currency: true,
      ageMinMonths: true, ageMaxMonths: true, minChildren: true, maxChildren: true,
      partyLocationType: true, details: true, description: true, videoUrl: true, interestSlugs: true,
      components: { where: { archivedAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }], select: packageAddonSelect },
      place: { select: { title: true, shortAddress: true, displayAddress: true, googleRating: true, googleUserRatingsTotal: true, ownerBusiness: { select: { id: true, name: true } } } },
    },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take: Math.min(BIRTHDAY_CATALOG_CAP, Math.max(1, limit)),
  });
  if (offers.length === BIRTHDAY_CATALOG_CAP) {
    // A bounded result may have omitted later offers, even after stable DB filtering.
    console.warn("[birthday/catalog] Offer cap reached; results may be truncated", {
      citySlug, cap: BIRTHDAY_CATALOG_CAP,
    });
  }
  const ratings = await getPlaceRatingSummaries(offers.flatMap((offer) =>
    offer.placeId && offer.place ? [{ id: offer.placeId, googleRating: offer.place.googleRating, googleUserRatingsTotal: offer.place.googleUserRatingsTotal }] : []));
  const bookable = await loadBookableOfferIds(offers.map((offer) => offer.id));
  return offers.flatMap((offer): BirthdayCatalogItem[] => {
    if ((offer.productType !== "PARTY_SERVICE" && offer.productType !== "PARTY_PACKAGE") ||
        !offer.placeId || !offer.place?.ownerBusiness) return [];
    if (offer.productType === "PARTY_SERVICE" && !offer.category) return [];
    const details = offer.productType === "PARTY_PACKAGE"
      ? extractPartyDetails(offer.details, offer.components)
      : { includedCategories: [], prepaymentTerms: null, cancellationTerms: null };
    const commonDetails = extractPartyDetails(offer.details, []);
    return [{
      id: offer.id,
      bookable: bookable.has(offer.id),
      slug: offer.slug,
      title: offer.title,
      productType: offer.productType,
      category: offer.category,
      placeId: offer.placeId,
      placeTitle: offer.place.title,
      businessId: offer.place.ownerBusiness.id,
      businessName: offer.place.ownerBusiness.name,
      coverImage: offer.coverImage,
      rating: ratings.get(offer.placeId) ?? null,
      address: offer.place.shortAddress ?? offer.place.displayAddress,
      description: offer.description ? stripHtml(offer.description).replace(/\s+/g, " ").trim() || null : null,
      videoUrl: offer.videoUrl,
      program: programSteps(offer.details),
      interestSlugs: offer.interestSlugs,
      includedTitles: offer.productType === "PARTY_PACKAGE"
        ? offer.components.filter((component) => !component.isOptional).map((component) => component.title) : [],
      priceFrom: publicPriceFrom(offer.priceMode, offer.priceFrom),
      priceMode: offer.priceMode, currency: offer.currency,
      ageMinMonths: offer.ageMinMonths, ageMaxMonths: offer.ageMaxMonths,
      minChildren: offer.minChildren, maxChildren: offer.maxChildren,
      locationType: offer.partyLocationType,
      includedCategories: details.includedCategories,
      ...(offer.productType === "PARTY_PACKAGE" ? projectPackageAddons(offer.id, offer.currency, offer.components, offer.details) : {}),
      prepaymentTerms: commonDetails.prepaymentTerms,
      cancellationTerms: commonDetails.cancellationTerms,
    }];
  });
}
