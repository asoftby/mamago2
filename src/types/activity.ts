import type { Intent } from "@/lib/intent";
import type { ActivityFormat, AgePolicy, PublicationPriceMode } from "@prisma/client";

export type ActivityType =
  | "EVENT_FIXED"
  | "PLACE_FLEX"
  | "CLASS_SCHEDULE"
  | "BIRTHDAY_BOOKING"
  | "ARTICLE";

export interface ActivityMock {
  id: string;
  slug?: string | null;
  citySlug?: string | null;
  href?: string;
  format?: ActivityFormat | null;
  type: ActivityType;
  discoveryIntent?: Intent;
  analyticsEntityType?: "EVENT" | "OFFER";
  title: string;
  description: string;
  image: string;
  /** Stored pixel size of `image` (MediaAsset); null/undefined = unknown. */
  imageWidth?: number | null;
  imageHeight?: number | null;
  coverMediaId?: string | null;
  ageFrom: number;
  ageTo: number;
  agePolicy?: AgePolicy;
  priceMin?: number;
  priceMax?: number;
  priceMode?: PublicationPriceMode;
  priceListUsesOt?: boolean;
  priceDetails?: string;
  currency: "BYN";
  district?: string;
  address?: string;
  dateStart?: string;
  dateEnd?: string;
  workingHours?: string;
  tags: string[];
  badge?: string;
  geoBadge?: string;
  ageHintBadge?: string;
  isPromoted?: boolean;
  crossRegionReason?: "PAID_BOOST" | "FAMILY_SIGNAL" | "EDITORIAL_OVERRIDE";
  crossRegionFamilyCount?: number;
  crossRegionOverrideId?: string;
  exposureId?: string;
  engagementScore?: number;
  rating?: number;
  reviewsCount?: number;
  /** Кнопка внизу карточки события («Записаться» / «Купить билет»); null — без кнопки. */
  cta?: import("@/lib/event/eventCardCta").EventCardCta | null;
}
