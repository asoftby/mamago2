import type { ActivityFormat } from "@prisma/client";
import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import { formatEventCardPrice } from "@/domain/pricing/publicCardPrice";
import type { PublicationPriceMode } from "@prisma/client";
import { getActivityFormatLabel } from "@/domain/activities/activity-format";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import type { ActivityMock } from "@/types/activity";
import { formatCardAge } from "@/lib/discovery/formatCardAge";
import type { EventCardProps } from "./EventCard";
import type { EventCardCta } from "@/lib/event/eventCardCta";

type EventListingSource = {
  id: string;
  title: string;
  slug?: string | null;
  citySlug: string;
  href?: string;
  imageUrl?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  format?: ActivityFormat | null;
  badge?: string | null;
  ageFrom?: number | null;
  ageTo?: number | null;
  dateStart?: string | null;
  dateEnd?: string | null;
  workingHours?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  priceListUsesOt?: boolean | null;
  priceMode?: PublicationPriceMode | null;
  cta?: EventCardCta | null;
};

function buildPriceLabel(
  source: Pick<EventListingSource, "priceMin" | "priceMax" | "priceMode">,
): string | undefined {
  return formatEventCardPrice({ priceMode: source.priceMode, priceFrom: source.priceMin, priceTo: source.priceMax }) ?? undefined;
}

function buildCategoryLabel(
  source: Pick<EventListingSource, "badge" | "format">,
): string | undefined {
  const parts: (string | undefined)[] = [
    source.badge ?? undefined,
    source.format === "ONLINE" ? getActivityFormatLabel(source.format) : undefined,
  ];
  return parts.filter(Boolean).join(" · ") || undefined;
}

function buildMetaLabel(
  source: Pick<EventListingSource, "ageFrom" | "ageTo" | "dateStart" | "dateEnd" | "workingHours">,
): string | undefined {
  const age = formatCardAge(source.ageFrom, source.ageTo);
  const date = source.dateStart
    ? formatRuShortDayMonthRange(source.dateStart, source.dateEnd ?? null)
    : source.workingHours ?? undefined;
  return [age, date].filter(Boolean).join(" · ") || undefined;
}

function eventListingToEventCard(source: EventListingSource): EventCardProps {
  const href =
    source.href ??
    publicActivityPath(source.id, source.citySlug, source.slug);

  return {
    id: source.id,
    title: source.title,
    href,
    imageUrl: source.imageUrl ?? null,
    imageWidth: source.imageWidth ?? null,
    imageHeight: source.imageHeight ?? null,
    categoryLabel: buildCategoryLabel(source),
    metaLabel: buildMetaLabel(source),
    priceLabel: buildPriceLabel(source),
    cta: source.cta ?? null,
    saveMeta: {
      dateISO: source.dateStart ?? null,
      dateEndISO: source.dateEnd ?? null,
    },
  };
}

export function activityMockToEventCard(
  activity: ActivityMock,
  fallbackCitySlug: string,
): EventCardProps {
  return { ...eventListingToEventCard({
    id: activity.id,
    title: activity.title,
    slug: activity.slug,
    citySlug: activity.citySlug ?? fallbackCitySlug,
    href: activity.href,
    imageUrl: activity.image ?? null,
    imageWidth: activity.imageWidth ?? null,
    imageHeight: activity.imageHeight ?? null,
    format: activity.format,
    badge: activity.badge ?? null,
    ageFrom: activity.ageFrom,
    ageTo: activity.ageTo,
    dateStart: activity.dateStart ?? null,
    dateEnd: activity.dateEnd ?? null,
    workingHours: activity.workingHours ?? null,
    priceMin: activity.priceMin ?? null,
    priceMax: activity.priceMax ?? null,
    priceListUsesOt: activity.priceListUsesOt ?? null,
    priceMode: activity.priceMode ?? null,
    cta: activity.cta ?? null,
  }), isPromoted: activity.isPromoted, rating: activity.rating, reviewsCount: activity.reviewsCount };
}

/** Same data as the poster card, arranged for a list row: «категория, возраст» above the title, date under it. */
export function activityMockToEventRow(activity: ActivityMock, fallbackCitySlug: string): EventCardProps {
  const card = activityMockToEventCard(activity, fallbackCitySlug);
  const date = activity.dateStart
    ? formatRuShortDayMonthRange(activity.dateStart, activity.dateEnd ?? null)
    : activity.workingHours ?? undefined;
  return {
    ...card,
    categoryLabel: [card.categoryLabel, formatCardAge(activity.ageFrom, activity.ageTo)].filter(Boolean).join(", ") || undefined,
    metaLabel: date,
  };
}
