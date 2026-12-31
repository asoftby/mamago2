import { getActivityFormatLabel } from "@/domain/activities/activity-format";
import { formatPublicCardPrice } from "@/domain/pricing/publicCardPrice";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { formatCardAge } from "@/lib/discovery/formatCardAge";
import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import type { ActivityMock } from "@/types/activity";

/** Что показывает карточка занятия: одна сборка для главной и для «Других занятий». */
export function classCardProps(activity: ActivityMock, citySlug: string) {
  const dateRange = activity.dateStart ? formatRuShortDayMonthRange(activity.dateStart, activity.dateEnd ?? null) : undefined;
  return {
    id: activity.id,
    title: activity.title,
    href: activity.href ?? publicActivityPath(activity.id, activity.citySlug ?? citySlug, activity.slug),
    imageUrl: activity.image,
    rating: activity.rating,
    reviewsCount: activity.reviewsCount,
    isPromoted: activity.isPromoted,
    categoryLabel: activity.format === "ONLINE" ? getActivityFormatLabel(activity.format) : undefined,
    dateLabel: [formatCardAge(activity.ageFrom, activity.ageTo), dateRange].filter(Boolean).join(" · ") || undefined,
    priceLabel: formatPublicCardPrice({ priceMode: activity.priceMode, priceFrom: activity.priceMin, priceTo: activity.priceMax, currency: activity.currency }) ?? undefined,
    cta: activity.cta,
    saveDateISO: activity.dateStart ?? null,
    saveDateEndISO: activity.dateEnd ?? null,
  };
}
