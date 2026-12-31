import type { MediaGalleryItem } from "@/lib/media/galleryTypes";
import { buildCollectionOfferSections, type CollectionCardSection } from "@/lib/article/collectionCardSections";
import { collectionOfferTypeLabel } from "@/lib/article/collectionOfferTypeLabel";
import { buildCollectionEventMedia } from "@/lib/article/collectionEventMedia";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveArticleDynamicAfisha } from "@/server/article/resolveArticleDynamicAfisha";
import type { ArticleDynamicAfishaData } from "@/components/article/blocks/ArticleDynamicAfishaBlock";
import { findArticleBySlug } from "@/lib/slug/articleSlugService";
import { parseArticleContentJson, type ArticleBlockMvp } from "@/lib/publications/articleMvp";
import { MAIN_ARTICLE_GALLERY_BLOCK_ID } from "@/lib/article/articleMainGallery";
import { collectArticlePlaceIds, resolveArticlePlaceCard } from "@/lib/article/articlePlaceResolution";
import { resolveUniqueConcurrently } from "@/lib/article/resolveUniqueConcurrently";
import { linkedItemsToCardBlocks } from "@/lib/journal/linkedItemBlocks";
import { deriveCollectionPartyMode, type CollectionPartyLead } from "@/lib/article/collectionPartyLead";
import { journalLabel } from "@/lib/journal/journalCardMeta";
import { loadClassCard } from "@/server/offers/classCard.service";
import type { ClassCard } from "@/lib/offers/classCard";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import { buildEventCardData, type ResolvedEventCardData } from "@/lib/article/collectionEventCard";
import { getOfferPageData } from "@/lib/offer/offerPageData";
import { getOfferPublicPath, getOfferPublicSection } from "@/lib/offers/offerPublicUrl";
import {
  type PlaceCardExtra,
  type ResolvedPlaceEmbedCard,
} from "@/lib/place/articlePlaceEmbedData";
import {
  loadArticlePlacesByIds,
  type ResolvedArticlePlace,
  type ResolvedArticlePlaceCard,
} from "@/lib/place/articlePlaceLiveData";
import {
  buildCityPublicPath,
  buildNationalArticlePath,
} from "@/lib/routing/cityPaths";
import {
  getPublicActivityDetailWhere,
  getPublicPublishedArticleWhere,
  getReleaseScopedPublicOfferWhere,
  getPublicRouteIndexWhere,
} from "@/server/public/publicContentVisibility";

export type { PlaceCardExtra } from "@/lib/place/articlePlaceEmbedData";

/** Без coverImage / seoImageAsset — на старой БД может не быть колонки coverImageId. */
const articleMvpBaseSelect = {
  id: true,
  geoScope: true,
  city: { select: { slug: true } },
  title: true,
  excerpt: true,
  subtitle: true,
  publicationType: true,
  slug: true,
  status: true,
  publishedAt: true,
  contentJson: true,
  heroImage: true,
  seoOgImage: true,
  authorLabel: true,
  authorUser: {
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
    },
  },
  category: {
    select: {
      nameRu: true,
    },
  },
  tags: {
    where: { isActive: true },
    select: {
      slug: true,
      title: true,
    },
    orderBy: { sortOrder: "asc" },
  },
} as const;

async function fetchArticleCoverImageId(articleId: string): Promise<string | null> {
  try {
    const r = await prisma.$queryRaw<Array<{ coverImageId: string | null }>>(
      Prisma.sql`SELECT "coverImageId" FROM "Article" WHERE id = ${articleId} LIMIT 1`,
    );
    return r[0]?.coverImageId ?? null;
  } catch {
    return null;
  }
}

async function resolveCoverMedia(coverImageId: string | null): Promise<{
  publicUrl: string | null;
  alt: string | null;
} | null> {
  if (!coverImageId) return null;
  return prisma.mediaAsset.findUnique({
    where: { id: coverImageId },
    select: { publicUrl: true, alt: true },
  });
}

const ARTICLE_CARD_SELECT = {
  heroImage: true,
  publicationType: true,
  coverImage: { select: { publicUrl: true } },
  category: { select: { nameRu: true } },
} as const;

function articleCardFields(article: {
  heroImage: string | null;
  publicationType: string;
  coverImage: { publicUrl: string | null } | null;
  category: { nameRu: string } | null;
}) {
  return { imageUrl: article.coverImage?.publicUrl ?? article.heroImage, categoryLabel: journalLabel({ publicationType: article.publicationType, category: { name: article.category?.nameRu } }) };
}

export type ResolvedActivityCard = {
  kind: "basic";
  href: string;
  title: string;
  meta?: string;
  imageUrl?: string | null;
  placeExtra?: PlaceCardExtra;
  /** Данные карточки события афиши (только EVENT). */
  event?: ResolvedEventCardData;
  /** Рубрика статьи — подпись на её карточке. */
  categoryLabel?: string;
};


export type ArticleShiftPreview = {
  shiftId: string;
  title?: string;
  dateFrom?: string;
  dateTo?: string;
  price?: string;
  oldPrice?: string;
  ageRange?: string;
  promoLabel?: string;
  spotsLeft?: number;
  capacity?: number;
  duration?: string;
};

export type ResolvedOfferEmbedCard = {
  kind: "offer-embed";
  sections?: CollectionCardSection[];
  offerId: string;
  /** Занятие с записью по заявке: группы, тарифы и окно записи — те же, что на странице. */
  classCard?: ClassCard | null;
  /** Праздничный пакет: что входит и дополнения, которые можно выбрать прямо в карточке. */
  packageComposition?: OfferPageData["packageComposition"];
  basePriceByn?: number | null;
  href: string;
  title: string;
  imageUrl?: string | null;
  typeLabel: string;
  placeName?: string | null;
  shortDescription?: string | null;
  ageLabel?: string | null;
  formatLabel?: string | null;
  priceLabel?: string | null;
  discountBadge?: string | null;
  ratingValue?: number | null;
  ratingCount?: number | null;
  metaItems: Array<{ id: string; label: string; value: string }>;
  schedulePreview: ArticleShiftPreview[];
  ctaLabel: string;
  ctaMode: "camp-shift" | "phone" | "external" | "details";
  ctaPhone?: string | null;
  ctaHref?: string | null;
  /** «Площадка о себе» (Offer.venuePitch). */
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
  /** Есть только у Party-офферов, которые принимают заявку на праздник (Party-поток). */
  party?: CollectionPartyLead | null;
  venuePitch?: string | null;
  /** «Учтите» (Offer.visitorNote). */
  visitorNote?: string | null;
  mediaItems?: MediaGalleryItem[];
};

export type ArticleMvpResolvedBlock =
  | (ArticleBlockMvp & { type: "intro" })
  | (ArticleBlockMvp & { type: "text" })
  | (ArticleBlockMvp & { type: "quote" })
  | (ArticleBlockMvp & { type: "heading" })
  | (ArticleBlockMvp & { type: "callout" })
  | (Extract<ArticleBlockMvp, { type: "image" }> & {
      imageUrl: string | null;
      imageAlt: string;
      imageCaption: string | null;
      imageWidth: number | null;
      imageHeight: number | null;
    })
  | (Extract<ArticleBlockMvp, { type: "gallery" }> & {
      images: Array<{
        id: string;
        url: string | null;
        alt: string | null;
        caption: string | null;
        width: number | null;
        height: number | null;
      }>;
    })
  | (Extract<ArticleBlockMvp, { type: "dynamicAfisha" }> & { afisha: ArticleDynamicAfishaData | null })
  | (Extract<ArticleBlockMvp, { type: "activityCard" }> & {
      card: ResolvedActivityCard | ResolvedOfferEmbedCard | ResolvedPlaceEmbedCard | ResolvedArticlePlaceCard | null;
    })
  | Extract<ArticleBlockMvp, { type: "embed" }>
  | Extract<ArticleBlockMvp, { type: "contacts" | "price" | "openingHours" | "info" }>;

function parseRuDateToTimestamp(value?: string | null): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) return Number.POSITIVE_INFINITY;
  return new Date(`${match[3]}-${match[2]}-${match[1]}T00:00:00`).getTime();
}

function sortShiftsNearestFirst(shifts: ArticleShiftPreview[]): ArticleShiftPreview[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayTs = today.getTime();

  return [...shifts].sort((left, right) => {
    const leftTs = parseRuDateToTimestamp(left.dateFrom);
    const rightTs = parseRuDateToTimestamp(right.dateFrom);
    const leftPast = leftTs < todayTs;
    const rightPast = rightTs < todayTs;
    if (leftPast !== rightPast) return leftPast ? 1 : -1;
    return leftTs - rightTs;
  });
}

/** Same place projection for the linked Activity.place and the actual EventVenue.place. */
const EVENT_CARD_PLACE_SELECT = {
  id: true,
  slug: true,
  title: true,
  customAddress: true,
  formattedAddr: true,
  districtManual: { select: { name: true } },
  districtAuto: { select: { name: true } },
  metroManual: { select: { name: true } },
  metroAuto: { select: { name: true } },
  city: { select: { slug: true } },
} satisfies Prisma.PlaceSelect;

/** One projection for single and batched event collection cards; no N+1 queries. */
const EVENT_CARD_SELECT = {
  format: true,
  venue: {
    select: {
      kind: true,
      title: true,
      addressLine: true,
      place: { select: EVENT_CARD_PLACE_SELECT },
    },
  },
  nextOccurrenceAt: true,
  ageMinMonths: true,
  ageMaxMonths: true,
  ageTags: true,
  agePolicy: true,
  priceFrom: true,
  priceTo: true,
  currency: true,
  coverImageUrl: true,
  coverImageId: true,
  scheduleJson: true,
  images: { orderBy: { sortOrder: "asc" }, select: { id: true, url: true, mediaAssetId: true } },
  description: true,
  eventCategory: { select: { nameRu: true } },
  place: { select: EVENT_CARD_PLACE_SELECT },
} satisfies Prisma.ActivitySelect;

async function resolveActivityCard(
  b: Extract<ArticleBlockMvp, { type: "activityCard" }>,
  prefetched?: Map<string, ResolvedActivityCard>,
): Promise<ResolvedActivityCard | ResolvedOfferEmbedCard | null> {
  if (!b.entityId.trim()) return null;
  if (b.entityType === "PLACE") return null;
  if (b.entityType !== "OFFER" && prefetched) {
    return prefetched.get(`${b.entityType}:${b.entityId}`) ?? null;
  }
  if (b.entityType === "EVENT") {
    const a = await prisma.activity.findFirst({
      where: { id: b.entityId, ...getPublicActivityDetailWhere() },
      select: {
        title: true,
        slug: true,
        type: true,
        ...EVENT_CARD_SELECT,
      },
    });
    if (!a) return null;
    const citySlug = a.place?.city?.slug ?? a.venue?.place?.city?.slug;
    const cs = citySlug ?? "minsk";
    const href = `/${cs}/events/${a.slug ?? b.entityId}`;
    return { kind: "basic", href, title: a.title, event: buildEventCardData(a) };
  }
  if (b.entityType === "OFFER") {
    const o = await prisma.offer.findFirst({
      where: { id: b.entityId, ...getReleaseScopedPublicOfferWhere() },
      select: {
        id: true,
        title: true,
        slug: true,
        kind: true,
        campProgramType: true,
        venuePitch: true,
        videoUrl: true,
        ageMinMonths: true,
        ageMaxMonths: true,
        visitorNote: true,
        productType: true,
        category: true,
        partyLocationType: true,
        minChildren: true,
        maxChildren: true,
        priceFrom: true,
        placements: { where: { key: "BIRTHDAY", status: "APPROVED" }, select: { id: true }, take: 1 },
        components: { orderBy: { position: "asc" }, select: { title: true, isOptional: true } },
        place: {
          select: {
            ownerBusinessId: true,
            city: { select: { slug: true } },
          },
        },
      },
    });
    if (!o) return null;
    if (!o.slug) {
      return { kind: "basic", href: "#", title: o.title };
    }

    const citySlug = o.place?.city?.slug ?? "minsk";
    const href = getOfferPublicPath({ slug: o.slug }, citySlug);

    const offerData = await getOfferPageData({
      citySlug,
      section: getOfferPublicSection(o),
      slug: o.slug,
    });

    if (!offerData) return null;

    const ageLabel =
      offerData.metaGrid.find((item) => item.id === "age")?.value?.trim() || null;
    const formatLabel =
      offerData.metaGrid.find((item) => item.id === "format")?.value?.trim() || null;
    const rawPriceLabel =
      offerData.pricing.priceFrom?.trim() ||
      offerData.pricing.singlePrice?.trim() ||
      (offerData.pricing.priceDisplay && offerData.pricing.priceUnit
        ? `${offerData.pricing.priceDisplay} ${offerData.pricing.priceUnit}`
        : null);
    // «от» — часть условия: без него начальная цена читается как окончательная.
    const priceLabel = rawPriceLabel && offerData.pricing.priceMode === "FROM" && !rawPriceLabel.startsWith("от")
      ? `от ${rawPriceLabel}` : rawPriceLabel;

    const schedulePreview = sortShiftsNearestFirst(
      (offerData.schedule?.items ?? []).map((item) => ({
        shiftId: item.id,
        title: item.title,
        dateFrom: item.dateFrom,
        dateTo: item.dateTo,
        price: item.price,
        oldPrice: item.oldPrice,
        ageRange: item.ageRange,
        promoLabel: item.promoLabel,
        spotsLeft: item.spotsLeft,
        capacity: item.capacity,
        duration: item.duration,
      })),
    );

    const typeLabel = collectionOfferTypeLabel(o.productType, offerData.offerType);

    const firstDiscount = offerData.pricing.discounts?.[0];
    const discountBadge = firstDiscount
      ? [firstDiscount.rate, firstDiscount.label].filter(Boolean).join(" • ") || null
      : null;

    const metaItems = offerData.metaGrid.map((item) => ({
      id: item.id,
      label: item.label,
      value: item.value,
    }));

    let ctaMode: ResolvedOfferEmbedCard["ctaMode"] = "details";
    if (schedulePreview.length > 0 && offerData.schedule?.type === "shifts") {
      ctaMode = "camp-shift";
    } else if (offerData.cta.phone?.trim()) {
      ctaMode = "phone";
    } else if (offerData.cta.link?.trim()) {
      ctaMode = "external";
    }

    const partyMode = deriveCollectionPartyMode({
      id: o.id,
      productType: o.productType,
      category: o.category,
      partyLocationType: o.partyLocationType,
      hasApprovedBirthdayPlacement: o.placements.length > 0,
      ownerBusinessId: o.place?.ownerBusinessId ?? null,
    });
    const partyLead: CollectionPartyLead | null = partyMode
      ? { mode: partyMode, citySlug, minChildren: o.minChildren, maxChildren: o.maxChildren }
      : null;

    return {
      kind: "offer-embed",
      offerId: offerData.id,
      href,
      title: offerData.title,
      imageUrl: offerData.media.posterUrl || undefined,
      typeLabel,
      sections: buildCollectionOfferSections(offerData, o.components),
      placeName: offerData.place?.name ?? null,
      shortDescription: offerData.shortDescription ?? null,
      ageLabel,
      formatLabel,
      priceLabel,
      discountBadge,
      ratingValue: offerData.averageRating ?? offerData.place?.rating ?? null,
      ratingCount: offerData.reviewsCount ?? offerData.place?.ratingsCount ?? null,
      metaItems,
      classCard: o.productType === "REGULAR_ACTIVITY" || o.productType === "ONE_TIME_ACTIVITY"
        ? await loadClassCard(o.id) : null,
      packageComposition: offerData.packageComposition,
      basePriceByn: o.priceFrom ?? null,
      schedulePreview,
      ctaLabel: offerData.cta.primaryLabel || "Записаться",
      ctaMode,
      ctaPhone: offerData.cta.phone ?? null,
      ctaHref: offerData.cta.link ?? null,
      ageMinMonths: o.ageMinMonths,
      ageMaxMonths: o.ageMaxMonths,
      party: partyLead,
      venuePitch: o.venuePitch?.trim() || null,
      visitorNote: o.visitorNote?.trim() || null,
      mediaItems: buildCollectionEventMedia({
        title: offerData.title,
        coverImageUrl: offerData.media.posterUrl ?? null,
        images: offerData.media.gallery.map((image, index) => ({ id: `offer-photo-${index}`, url: image.url })),
        scheduleJson: { reelsUrl: o.videoUrl },
      }),
    };
  }
  if (b.entityType === "ROUTE") {
    const r = await prisma.route.findFirst({
      where: { id: b.entityId, ...getPublicRouteIndexWhere() },
      select: { title: true, slug: true },
    });
    if (!r) return null;
    return { kind: "basic", href: `/routes/${r.slug}`, title: r.title };
  }
  // ARTICLE
  const article = await prisma.article.findFirst({
    where: { id: b.entityId, ...getPublicPublishedArticleWhere() },
    select: {
      title: true,
      slug: true,
      geoScope: true,
      city: { select: { slug: true } },
      ...ARTICLE_CARD_SELECT,
    },
  });
  if (!article) return null;
  let articleHref = "#";
  if (article.slug) {
    if (article.geoScope === "CITY" && article.city?.slug) {
      articleHref = buildCityPublicPath({
        citySlug: article.city.slug,
        type: "article",
        slug: article.slug,
      });
    } else {
      articleHref = buildNationalArticlePath(article.slug);
    }
  }
  return {
    kind: "basic",
    href: articleHref,
    title: article.title,
    ...articleCardFields(article),
  };
}

/** Карточка одного предложения — для раскрытия строки в списке под местом. */
export async function resolveOfferEmbedCard(offerId: string): Promise<ResolvedOfferEmbedCard | null> {
  const card = await resolveActivityCard({ type: "activityCard", entityType: "OFFER", entityId: offerId } as Extract<ArticleBlockMvp, { type: "activityCard" }>);
  return card?.kind === "offer-embed" ? card : null;
}

async function loadBasicActivityCards(
  blocks: ArticleBlockMvp[],
): Promise<Map<string, ResolvedActivityCard>> {
  const idsByType = {
    EVENT: new Set<string>(),
    ROUTE: new Set<string>(),
    ARTICLE: new Set<string>(),
  };
  for (const block of blocks) {
    if (block.type !== "activityCard" || block.entityType === "PLACE" || block.entityType === "OFFER") continue;
    const entityId = block.entityId.trim();
    if (entityId) idsByType[block.entityType].add(entityId);
  }

  const [events, routes, articles] = await Promise.all([
    idsByType.EVENT.size
      ? prisma.activity.findMany({
          where: { id: { in: [...idsByType.EVENT] }, ...getPublicActivityDetailWhere() },
          select: {
            id: true,
            title: true,
            slug: true,
            ...EVENT_CARD_SELECT,
          },
        })
      : [],
    idsByType.ROUTE.size
      ? prisma.route.findMany({
          where: { id: { in: [...idsByType.ROUTE] }, ...getPublicRouteIndexWhere() },
          select: { id: true, title: true, slug: true, coverImageUrl: true },
        })
      : [],
    idsByType.ARTICLE.size
      ? prisma.article.findMany({
          where: { id: { in: [...idsByType.ARTICLE] }, ...getPublicPublishedArticleWhere() },
          select: { id: true, title: true, slug: true, geoScope: true, city: { select: { slug: true } }, ...ARTICLE_CARD_SELECT },
        })
      : [],
  ]);

  const cards = new Map<string, ResolvedActivityCard>();
  for (const event of events) {
    const citySlug = event.place?.city?.slug ?? event.venue?.place?.city?.slug ?? "minsk";
    cards.set(`EVENT:${event.id}`, { kind: "basic", href: `/${citySlug}/events/${event.slug ?? event.id}`, title: event.title, event: buildEventCardData(event) });
  }
  for (const route of routes) {
    cards.set(`ROUTE:${route.id}`, { kind: "basic", href: `/routes/${route.slug}`, title: route.title, imageUrl: route.coverImageUrl });
  }
  for (const article of articles) {
    let href = "#";
    if (article.slug) {
      href = article.geoScope === "CITY" && article.city?.slug
        ? buildCityPublicPath({ citySlug: article.city.slug, type: "article", slug: article.slug })
        : buildNationalArticlePath(article.slug);
    }
    cards.set(`ARTICLE:${article.id}`, { kind: "basic", href, title: article.title, ...articleCardFields(article) });
  }
  return cards;
}

export async function buildArticleMvpResolvedBlocks(
  blocks: ArticleBlockMvp[],
  dependencies: {
    loadPlaces?: (ids: string[]) => Promise<Map<string, ResolvedArticlePlace>>;
    loadBasicCards?: (blocks: ArticleBlockMvp[]) => Promise<Map<string, ResolvedActivityCard>>;
    /** The published article city, never the visitor selected city. */
    citySlug?: string | null;
    /** Metadata reads must not execute feed ranking or register commercial exposures. */
    hydrateDynamicAfisha?: boolean;
  } = {},
): Promise<ArticleMvpResolvedBlock[]> {
  const renderableBlocks = blocks.filter(
    (block) => block.id !== MAIN_ARTICLE_GALLERY_BLOCK_ID,
  );
  const out: ArticleMvpResolvedBlock[] = [];
  const mediaIds = new Set<string>();
  for (const b of renderableBlocks) {
    if (b.type === "image" && b.mediaId) mediaIds.add(b.mediaId);
    if (b.type === "gallery") b.mediaIds.forEach((id) => mediaIds.add(id));
  }
  const assets =
    mediaIds.size > 0
      ? await prisma.mediaAsset.findMany({
          where: { id: { in: [...mediaIds] } },
          select: { id: true, publicUrl: true, alt: true, title: true, caption: true, width: true, height: true },
        })
      : [];
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const [placesById, basicCards] = await Promise.all([
    (dependencies.loadPlaces ?? loadArticlePlacesByIds)(collectArticlePlaceIds(renderableBlocks)),
    (dependencies.loadBasicCards ?? loadBasicActivityCards)(renderableBlocks),
  ]);
  const offerBlocks = renderableBlocks.filter(
    (block): block is Extract<ArticleBlockMvp, { type: "activityCard" }> =>
      block.type === "activityCard" && block.entityType === "OFFER",
  );
  const offerCards = await resolveUniqueConcurrently(
    offerBlocks,
    (block) => block.entityId.trim() || null,
    resolveActivityCard,
  );

  const dynamicAfishaBlocks = dependencies.hydrateDynamicAfisha === false ? [] : renderableBlocks.filter(
    (block): block is Extract<ArticleBlockMvp, { type: "dynamicAfisha" }> =>
      block.type === "dynamicAfisha",
  );
  const resolvedAfisha = new Map(await Promise.all(dynamicAfishaBlocks.map(async (block) => [
    block.id,
    await resolveArticleDynamicAfisha({
      citySlug: dependencies.citySlug,
      period: block.period,
      occasionSlug: block.occasionSlug,
    }),
  ] as const)));

  for (const b of renderableBlocks) {
    if (b.type === "intro" || b.type === "text" || b.type === "quote" || b.type === "heading" || b.type === "callout") {
      out.push(b);
      continue;
    }
    if (b.type === "image") {
      const asset = b.mediaId ? assetById.get(b.mediaId) : undefined;
      out.push({
        ...b,
        imageUrl: asset?.publicUrl ?? null,
        imageAlt: b.alt?.trim() || asset?.alt?.trim() || asset?.title?.trim() || "",
        imageCaption: b.caption?.trim() || asset?.caption?.trim() || null,
        imageWidth: asset?.width ?? null,
        imageHeight: asset?.height ?? null,
      });
      continue;
    }
    if (b.type === "gallery") {
      out.push({
        ...b,
        images: b.mediaIds.map((id) => {
          const asset = assetById.get(id);
          return {
            id,
            url: asset?.publicUrl ?? null,
            alt: asset?.alt?.trim() || asset?.title?.trim() || null,
            caption: asset?.caption?.trim() || null,
            width: asset?.width ?? null,
            height: asset?.height ?? null,
          };
        }),
      });
      continue;
    }
    if (b.type === "activityCard") {
      let card: ResolvedActivityCard | ResolvedOfferEmbedCard | ResolvedPlaceEmbedCard | ResolvedArticlePlaceCard | null;
      if (b.entityType === "PLACE") {
        card = resolveArticlePlaceCard(b, placesById);
      } else if (b.entityType === "OFFER") {
        const key = b.entityId.trim();
        card = offerCards.get(key) ?? null;
      } else {
        card = await resolveActivityCard(b, basicCards);
      }
      out.push({ ...b, card });
      continue;
    }
    if (b.type === "dynamicAfisha") {
      out.push({ ...b, afisha: resolvedAfisha.get(b.id) ?? null });
      continue;
    }
    if (b.type === "embed" || b.type === "contacts" || b.type === "price" || b.type === "openingHours" || b.type === "info") {
      out.push(b);
    }
  }
  return out;
}

/** Shared block resolution for standalone and continuous-reading articles. */
export async function resolvePublicArticleBlocks(
  articleId: string,
  contentBlocks: ArticleBlockMvp[],
  options: { citySlug?: string | null; hydrateDynamicAfisha?: boolean } = {},
): Promise<ArticleMvpResolvedBlock[]> {
  const linkedRows = await prisma.articleLinkedItem.findMany({
    where: { articleId },
    orderBy: { position: "asc" },
    select: { id: true, kind: true, position: true, activityId: true, offerId: true, linkedArticleId: true },
  });
  const linkedBlocks = linkedItemsToCardBlocks(linkedRows);
  const resolvedBlocks = await buildArticleMvpResolvedBlocks([...contentBlocks, ...linkedBlocks], options);
  // Hidden or unpublished linked entities must not produce broken cards.
  return resolvedBlocks.filter(
    (block) => !(block.type === "activityCard" && block.id.startsWith("linked-") && !block.card),
  );
}

export async function loadArticleMvpBySlugPublic(
  slug: string,
  cityId: string | null,
  options: { hydrateDynamicAfisha?: boolean } = {},
) {
  const resolved = await findArticleBySlug(slug, cityId);
  if (!resolved) return null;
  const article = await prisma.article.findFirst({
    where: {
      id: resolved.articleId,
      ...getPublicPublishedArticleWhere(),
    },
    select: articleMvpBaseSelect,
  });
  if (!article) return null;
  const cover = await resolveCoverMedia(await fetchArticleCoverImageId(article.id));
  const content = parseArticleContentJson(article.contentJson);
  const blocks = await resolvePublicArticleBlocks(article.id, content.blocks, {
    citySlug: article.geoScope === "CITY" ? article.city?.slug ?? null : null,
    hydrateDynamicAfisha: options.hydrateDynamicAfisha,
  });
  if (blocks.length === 0) return null;
  const heroUrl = cover?.publicUrl ?? article.heroImage ?? article.seoOgImage ?? null;
  return {
    id: article.id,
    title: article.title,
    excerpt: article.excerpt,
    subtitle: article.subtitle,
    publicationType: article.publicationType,
    slug: article.slug,
    status: article.status,
    publishedAt: article.publishedAt,
    heroUrl,
    heroAlt: cover?.alt ?? article.title,
    coverCaption: content.coverCaption ?? null,
    blocks,
    author: article.authorUser
      ? { displayName: article.authorUser.displayName, avatarUrl: article.authorUser.avatarUrl }
      : article.authorLabel
        ? { displayName: article.authorLabel, avatarUrl: null }
        : null,
    categoryLabel: article.category?.nameRu ?? null,
    tags: article.tags,
  };
}

/** Fetch 3 recent breaking news articles by canonical publication type. */
export async function loadRelatedBreakingNews(excludeId: string) {
  const rows = await prisma.article.findMany({
    where: {
      ...getPublicPublishedArticleWhere(),
      publicationType: "BREAKING_NEWS",
      id: { not: excludeId },
    },
    orderBy: { publishedAt: "desc" },
    take: 3,
    select: {
      id: true,
      title: true,
      slug: true,
      excerpt: true,
      publishedAt: true,
      heroImage: true,
      seoOgImage: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    slug: r.slug,
    excerpt: r.excerpt,
    publishedAt: r.publishedAt,
    heroUrl: r.heroImage ?? r.seoOgImage ?? null,
  }));
}

export async function loadArticleMvpById(articleId: string) {
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    select: articleMvpBaseSelect,
  });
  if (!article) return null;
  const cover = await resolveCoverMedia(await fetchArticleCoverImageId(articleId));
  const content = parseArticleContentJson(article.contentJson);
  const blocks = await buildArticleMvpResolvedBlocks(content.blocks, {
    citySlug: article.geoScope === "CITY" ? article.city?.slug ?? null : null,
  });
  const heroUrl = cover?.publicUrl ?? article.heroImage ?? article.seoOgImage ?? null;
  return {
    id: article.id,
    title: article.title,
    excerpt: article.excerpt,
    subtitle: article.subtitle,
    publicationType: article.publicationType,
    slug: article.slug,
    status: article.status,
    publishedAt: article.publishedAt,
    heroUrl,
    heroAlt: cover?.alt ?? article.title,
    blocks,
    authorUserId: article.authorUser?.id ?? null,
    author: article.authorUser
      ? { displayName: article.authorUser.displayName, avatarUrl: article.authorUser.avatarUrl }
      : article.authorLabel?.trim()
        ? { displayName: article.authorLabel, avatarUrl: null }
        : null,
    categoryLabel: article.category?.nameRu ?? null,
    tags: article.tags,
  };
}
