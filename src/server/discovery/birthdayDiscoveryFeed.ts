import { PARTY_OFFER_PRIMARY_LABEL } from "@/lib/birthday/partyOfferCta";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { loadBookableOfferIds } from "@/server/offers/bookableOffers.service";
import { resolveTerritoryScope } from "@/server/territory/territoryScope";
import { ActivityFormat, PartyCategory, type AgePolicy, type PublicationPriceMode } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import type { ActivityMock } from "@/types/activity";
import type { Prisma } from "@prisma/client";
import { buildCanonicalOfferPriceWhere, buildClassesAgeWhere } from "@/server/discovery/offerFilterWhere";
import { buildPriceDistribution } from "@/server/discovery/priceDistribution";
import { getPublicBirthdayOfferWhere } from "@/server/birthday/birthdayOfferVisibility";

const CATEGORY_LABELS: Partial<Record<PartyCategory, string>> = {
  VENUE: "Площадка",
  ANIMATOR: "Аниматор",
  SHOW: "Шоу",
  MASTER_CLASS: "Мастер-класс",
  CAKE: "Торт",
  FOOD: "Угощения",
  DECOR: "Декор",
  PHOTO: "Фото",
  PROGRAM: "Программа",
  OTHER: "Услуга для праздника",
};

type BirthdayCardOffer = {
  id: string;
  slug: string | null;
  title: string;
  description: string | null;
  coverImage: string | null;
  productType: "PARTY_SERVICE" | "PARTY_PACKAGE";
  category: PartyCategory | null;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  agePolicy: AgePolicy;
  priceMode: PublicationPriceMode;
  priceFrom: number | null;
  priceTo: number | null;
  currency: string;
};

/** Party offers are OFFER cards, never EVENT/Activity cards from «Куда пойти». */
export function projectBirthdayOfferCard(offer: BirthdayCardOffer, citySlug: string): ActivityMock {
  return {
    id: offer.id,
    slug: offer.slug,
    citySlug,
    href: getOfferPublicPath(offer, citySlug),
    type: "BIRTHDAY_BOOKING",
    discoveryIntent: "birthday",
    analyticsEntityType: "OFFER",
    title: offer.title,
    description: offer.description ?? "",
    image: offer.coverImage ?? "",
    format: ActivityFormat.OFFLINE,
    ageFrom: offer.ageMinMonths == null ? 0 : Math.max(0, Math.floor(offer.ageMinMonths / 12)),
    ageTo: offer.ageMaxMonths == null ? 17 : Math.ceil(offer.ageMaxMonths / 12),
    agePolicy: offer.agePolicy,
    priceMode: offer.priceMode,
    priceMin: offer.priceFrom ?? undefined,
    priceMax: offer.priceTo ?? undefined,
    currency: offer.currency as ActivityMock["currency"],
    tags: [],
    badge: offer.productType === "PARTY_PACKAGE"
      ? "Праздник под ключ"
      : (offer.category ? CATEGORY_LABELS[offer.category] : null) ?? "Услуга для праздника",
  };
}

export type BirthdayFiltersInput = {
  /** A kind of service, or «PACKAGE» for a turnkey party. */
  category?: PartyCategory | "PACKAGE" | null;
  age?: string[];
  free?: boolean;
  priceMin?: number | null;
  priceMax?: number | null;
};

async function birthdayWhere(cityId: string, citySlug: string, filters: BirthdayFiltersInput): Promise<Prisma.OfferWhereInput> {
  const scope = await resolveTerritoryScope(citySlug);
  const { category, age = [], free, priceMin, priceMax } = filters;
  const parts = [
    getPublicBirthdayOfferWhere(cityId, scope?.territoryIds),
    category === "PACKAGE" ? { productType: "PARTY_PACKAGE" as const } : category ? { productType: "PARTY_SERVICE" as const, category } : null,
    buildClassesAgeWhere(age),
    buildCanonicalOfferPriceWhere({ free, priceMin: free ? null : priceMin, priceMax: free ? null : priceMax }),
  ];
  return { AND: parts.filter((part) => part != null) };
}

/** For the filter window: how many offers match and how their prices spread (the price itself left out). */
export async function getBirthdayFacets(cityId: string, citySlug: string, filters: BirthdayFiltersInput) {
  const [where, unpriced] = await Promise.all([
    birthdayWhere(cityId, citySlug, filters),
    birthdayWhere(cityId, citySlug, { ...filters, free: false, priceMin: null, priceMax: null }),
  ]);
  const [count, priced] = await Promise.all([
    prisma.offer.count({ where }),
    prisma.offer.findMany({
      where: { AND: [unpriced, { priceMode: { in: ["FREE", "EXACT", "FROM", "RANGE"] }, priceFrom: { not: null } }] },
      select: { priceFrom: true },
    }),
  ]);
  return { count, price: buildPriceDistribution(priced.flatMap((row) => (row.priceFrom == null ? [] : [row.priceFrom]))) };
}

/** Stable, database-paginated public birthday catalog. */
export async function getBirthdayDiscoveryPage(
  cityId: string,
  citySlug: string,
  requestedPage: number,
  requestedPageSize = 24,
  filters: BirthdayFiltersInput = {},
) {
  const pageSize = Math.max(1, Math.min(60, Math.trunc(requestedPageSize) || 24));
  const page = Math.max(1, Math.trunc(requestedPage) || 1);
  const where = await birthdayWhere(cityId, citySlug, filters);
  const [total, rows] = await prisma.$transaction([
    prisma.offer.count({ where }),
    prisma.offer.findMany({
      where,
      select: {
        id: true, slug: true, title: true, description: true, coverImage: true,
        place: { select: { city: { select: { slug: true } } } },
        productType: true, category: true, ageMinMonths: true, ageMaxMonths: true,
        agePolicy: true, priceMode: true, priceFrom: true, priceTo: true, currency: true,
      },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const bookable = await loadBookableOfferIds(rows.map((offer) => offer.id));
  const activities = rows.flatMap((offer): ActivityMock[] =>
    offer.slug && (offer.productType === "PARTY_SERVICE" || offer.productType === "PARTY_PACKAGE")
      ? [withPartyCta(projectBirthdayOfferCard({ ...offer, productType: offer.productType },
          offer.place?.city?.slug ?? citySlug), bookable.has(offer.id))]
      : [],
  );
  return { activities, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** The card button says what the offer page does: «Заказать», or nothing to press. */
function withPartyCta(card: ActivityMock, bookable: boolean): ActivityMock {
  if (!bookable) return { ...card, cta: null };
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) return card;
  return { ...card, cta: { kind: "page", label: PARTY_OFFER_PRIMARY_LABEL, url: card.href + "?book=1" } };
}

/** @deprecated Use getBirthdayDiscoveryPage for visible catalog pages. */
export async function getBirthdayDiscoveryFeed(cityId: string, citySlug: string): Promise<ActivityMock[]> {
  return (await getBirthdayDiscoveryPage(cityId, citySlug, 1, 80)).activities;
}
