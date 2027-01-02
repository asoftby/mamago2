"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { DISCUSSIONS_COUNT } from "@/features/discussions/count";
import { useRef, useState } from "react";
import dynamic from "next/dynamic";
const ReviewDialog = dynamic(() => import("@/components/place/ReviewDialog").then(m => m.ReviewDialog), { ssr: false });
import { PlaceHero } from "./PlaceHero";
import { PlaceInvite } from "./PlaceInvite";
import { PlaceStickyActionBar } from "./PlaceStickyActionBar";
import { PlaceEventsSection } from "./PlaceEventsSection";
import { PlaceOffersSection } from "./PlaceOffersSection";
import { PlaceAboutSection } from "./PlaceAboutSection";
import { PlaceReviewsSection } from "./PlaceReviewsSection";
import { PlaceReputationOverviewSection } from "./PlaceReputationOverviewSection";
import type { PlaceReputationOverview } from "@/lib/feedback/placeReputation";
import { PlaceNetworkSection, type NetworkPlace } from "@/components/place/PlaceNetworkSection";
import { PriceListBlock } from "@/components/shared/PriceListBlock";
import { FaqSection } from "@/components/public/FaqSection";
import type { ActivityMock } from "@/types/activity";
import type { PriceData } from "@/lib/priceItems";
import type { FaqItem } from "@/lib/faq/faqItems";
import type { NormalizedPlacePhone } from "@/lib/place/placePhones";
import type { MediaGalleryItem } from "@/lib/media/galleryTypes";
import type { CanonicalCtaObject } from "@/lib/cta-platform";
import { LocationMap } from "@/components/shared/LocationBlock";

import { DiscussionsSection } from "@/features/discussions/DiscussionsSection";
import { DISCUSSIONS_ENABLED } from "@/features/discussions/enabled";

interface MarketplacePlacePageProps {
  place: {
    id: string;
    title: string;
    slug: string;
    shortDesc: string;
    description: string;
    logoUrl?: string | null;
    rating?: number;
    reviewCount?: number;
    ratingSource?: "MAMAGO" | "GOOGLE";
    mamagoRating?: number | null;
    mamagoReviewCount?: number;
    googleRating?: number | null;
    googleReviewCount?: number | null;
    googleMapsReviewsUrl?: string | null;

    // Contact
    phones: NormalizedPlacePhone[];
    website?: string;
    instagramUrl?: string;
    facebookUrl?: string;
    vkUrl?: string;
    youtubeUrl?: string;
    telegramUrl?: string;
    tiktokUrl?: string;

    // Location
    address?: string;
    city?: string;
    district?: string;
    metro?: string;
    latitude?: number;
    longitude?: number;
    /** Основная категория места (для hero) */
    categoryLabel?: string;

    // Breadcrumbs & Maps
    breadcrumbItems: Array<{ label: string; href?: string }>;
    mapsOpenUrl?: string;
    mapsDirectionsUrl?: string;
    workingHoursSummary?: string;
    isOpenNow?: boolean;
    todayHoursText?: string;
    /** «закроется в 18:00» / «откроется завтра в 09:00» — вторая строка статуса в карточке. */
    hoursStatusDetail?: string;
    /** Коротко для карточки: «до 18:00» / «с 09:00». */
    hoursStatusShort?: string;

    // Additional info
    yearFounded?: number;
    ageRange?: string;
    format?: string;
    categories?: string[];

    // Media
    media?: {
      posterUrl?: string;
      posterAlt: string;
      galleryItems: MediaGalleryItem[];
    };

    priceData?: PriceData;
    faqItems?: FaqItem[];
    updatedAt?: Date | string | null;
    fallbackUrl?: string;
    resolvedCta?: CanonicalCtaObject;
  };

  eventActivities?: ActivityMock[];
  citySlug?: string;

  offers?: Array<{
    id: string;
    rating?: number;
    reviewsCount?: number;
    title: string;
    slug: string;
    kind: string;
    campProgramType?: string | null;
    imageUrl?: string;
    description?: string;
    price?: number;
    category?: string;
    duration?: string;
  }>;

  reviews?: Array<{
    id: string;
    isPublicReview?: boolean;
    source: "MAMAGO" | "GOOGLE";
    authorName: string;
    authorAvatarUrl?: string | null;
    rating: number;
    text?: string | null;
    publishedAt: Date | string;
    relativeTimeDescription?: string | null;
    ownerReplyText?: string | null;
    ownerReplyAuthorName?: string | null;
    ownerReplyCreatedAt?: Date | string | null;
  }>;

  /** Показать «Редактировать» с шагами визарда (те же права, что у редактора места). */
  reputation?: PlaceReputationOverview;
  allowReviewSubmission?: boolean;
  /** Гость читает обсуждения, но для ответа и сердечка должен войти. */
  viewerIsGuest?: boolean;
  ownerEditPlaceId?: string;
  /** Страница без владельца: куда ведёт «Это моё место» и пришёл ли человек по личной ссылке из письма. */
  claim?: { href: string; inviteToken: string | null };
  relatedPlaces?: NetworkPlace[];
  sectionNotes?: {
    offers?: string;
    events?: string;
    reviews?: string;
    relatedPlaces?: string;
  };
}

export function MarketplacePlacePage({
  place,
  eventActivities = [],
  citySlug = "minsk",
  offers = [],
  reviews = [],
  reputation,
  allowReviewSubmission = false,
  viewerIsGuest = true,
  ownerEditPlaceId,
  claim,
  relatedPlaces = [],
  sectionNotes,
}: MarketplacePlacePageProps) {
  const ctaRef = useRef<HTMLDivElement>(null);
  const legacyPlaceReviews = reputation ? reviews.filter((review) => review.source === "MAMAGO") : reviews;
  const [reviewOpen, setReviewOpen] = useState(false);
  const displayReviewCount = place.reviewCount;
  const displayRating = place.rating;

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: place.title,
        text: place.shortDesc,
        url: window.location.href,
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
    }
  };

  const stickyAddressLine = place.address?.trim() || undefined;
  // Нижняя плашка: название, ниже адрес и (если известно) точка статуса с «до 18:00» / «с 09:00».
  const stickyStatusLabel =
    place.isOpenNow != null
      ? place.hoursStatusShort ?? (place.isOpenNow ? "Открыто" : "Закрыто")
      : undefined;
  const stickyDetailLine = place.title;

  return (
    <div
      className="pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0"
      style={{ background: "#ffffff", minHeight: "100vh" }}
    >
      {claim?.inviteToken ? <PlaceInvite token={claim.inviteToken} claimHref={claim.href} /> : null}

      {/* Hero */}
      <PlaceHero
        claimHref={claim?.href}
        ctaRef={ctaRef}
        placeId={place.id}
        placeSlug={place.slug}
        title={place.title}
        shortDesc={place.shortDesc}
        address={place.address}
        metro={place.metro}
        phones={place.phones}
        website={place.website}
        instagramUrl={place.instagramUrl}
        logoUrl={place.logoUrl}
        mapsDirectionsUrl={place.mapsDirectionsUrl}
        ageRange={place.ageRange}
        rating={displayRating}
        reviewCount={displayReviewCount}
        discussionsCount={DISCUSSIONS_COUNT}
        ratingSource={place.ratingSource}
        reputationSummary={reputation ? {
          mamaGoSignals: reputation.mamaGoSignals,
          googleRating: reputation.google?.rating,
          googleCount: reputation.google?.count,
        } : undefined}
        categoryLabel={place.categoryLabel}
        city={place.city}
        district={place.district}
        workingHoursSummary={place.workingHoursSummary}
        isOpenNow={place.isOpenNow}
        todayHoursText={place.todayHoursText}
        hoursStatusDetail={place.hoursStatusDetail}
        hoursStatusShort={place.hoursStatusShort}
        breadcrumbItems={place.breadcrumbItems}
        onShareClick={handleShare}
        ownerEditPlaceId={ownerEditPlaceId}
        media={place.media}
      />

      {/* About */}
      <PlaceAboutSection
        description={place.description}
        yearFounded={place.yearFounded}
        ageRange={place.ageRange}
        format={place.format}
        categories={place.categories}
      />

      <FaqSection items={place.faqItems} />

      {/* Working Hours */}
      {place.workingHoursSummary && (
        <WorkingHoursSection summary={place.workingHoursSummary} />
      )}

      {place.latitude != null && place.longitude != null ? (
        <section className="bg-white py-5" aria-label="Карта">
          <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7">
            <h2 className={`mb-4 ${BLOCK_HEADING}`}>Где находится</h2>
            <LocationMap name={place.title} lat={place.latitude} lng={place.longitude}
              className="aspect-video max-w-[760px] rounded-[24px] border border-[rgba(20,18,16,0.1)] bg-[#F6F1E9]" />
          </div>
        </section>
      ) : null}

      {/* Price list */}
      {place.priceData && (place.priceData.items.length > 0 || place.priceData.note.trim()) && (
        <section className="bg-white py-5">
          <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7">
            <h2 className={`mb-4 ${BLOCK_HEADING}`}>Цены</h2>
            <PriceListBlock
              items={place.priceData.items}
              note={place.priceData.note}
              updatedAt={place.updatedAt}
            />
          </div>
        </section>
      )}

      {/* Offers */}
      {offers.length > 0 && (
        <>
          <SectionNote text={sectionNotes?.offers} />
          <PlaceOffersSection offers={offers} placeId={place.slug} />
        </>
      )}

      {/* Events */}
      {eventActivities.length > 0 && (
        <>
          <SectionNote text={sectionNotes?.events} />
          <PlaceEventsSection activities={eventActivities} citySlug={citySlug} />
        </>
      )}

      {/* New source-separated reputation, enabled only after DB/ToS gates. */}
      {reputation ? (
        <PlaceReputationOverviewSection overview={reputation} />
      ) : null}

      {/* Legacy mamaGo comments remain visible, Google never masquerades as mamaGo. */}
      {legacyPlaceReviews.length > 0 && (
        <>
          <SectionNote text={sectionNotes?.reviews} />
          <PlaceReviewsSection
            reviews={legacyPlaceReviews}
            placeId={place.slug}
            rating={place.mamagoRating ?? undefined}
            reviewCount={place.mamagoReviewCount}
            legacyMode={Boolean(reputation)}
            googleRating={place.googleRating}
            googleReviewCount={place.googleReviewCount}
            googleMapsUrl={place.googleMapsReviewsUrl}
          />
        </>
      )}

      {allowReviewSubmission ? <section id={legacyPlaceReviews.length ? undefined : "reviews"} className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 lg:px-7">
        {!legacyPlaceReviews.length ? <h2 className={`mb-3 ${BLOCK_HEADING}`}>Отзывы</h2> : null}
        <button type="button" className="h-12 rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold hover:bg-[#ECE6DD]" onClick={() => setReviewOpen(true)}>Оставить публичный отзыв</button>
        {reviewOpen ? <ReviewDialog isOpen onClose={() => setReviewOpen(false)} placeId={place.id} placeName={place.title} /> : null}
      </section> : null}

      {DISCUSSIONS_ENABLED ? (
        <div className="py-5">
          <DiscussionsSection
            guest={viewerIsGuest}
            place={{
              name: place.title,
              caption: [place.categoryLabel, place.district].filter(Boolean).join(", ") || null,
              rating: displayRating ?? null,
            }}
          />
        </div>
      ) : null}

      {relatedPlaces.length > 0 && (
        <>
          <SectionNote text={sectionNotes?.relatedPlaces} />
          <PlaceNetworkSection places={relatedPlaces} />
        </>
      )}

      <PlaceStickyActionBar
        ctaRef={ctaRef}
        statusLabel={stickyStatusLabel}
        statusTone={place.isOpenNow == null ? undefined : place.isOpenNow ? "open" : "closed"}
        addressLine={stickyAddressLine}
        detailLine={stickyDetailLine}
        phones={place.phones}
        placeId={place.id}
        placeSlug={place.slug}
        placeTitle={place.title}
        coverImageUrl={place.logoUrl}
      />
    </div>
  );
}

function SectionNote({ text }: { text?: string }) {
  if (!text) return null;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
        {text}
      </div>
    </div>
  );
}

/* ─── Working Hours ─────────────────────────────────────────────────────── */

// Days that appear in the schedule text (labels match buildPublicWorkingHoursText)
const DAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const DAY_FULL_NAMES: Record<string, string> = {
  "Пн": "Понедельник",
  "Вт": "Вторник",
  "Ср": "Среда",
  "Чт": "Четверг",
  "Пт": "Пятница",
  "Сб": "Суббота",
  "Вс": "Воскресенье",
};

function WorkingHoursSection({ summary }: { summary: string }) {
  const lines = summary.split("\n").map((l) => l.trim()).filter(Boolean);
  const statusLine = lines[0] ?? "";
  const isByAppointment = statusLine.toLowerCase() === "по записи";
  const noteLines = isByAppointment ? lines.slice(1) : [];
  // Day rows: "Пн: 09:00–18:00" or "Пн: выходной"
  const dayRows = lines.filter((l) => DAY_LABELS.some((d) => l.startsWith(d + ":")));
  return (
    <section className="bg-white py-5">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7">
        <h2 className={`mb-4 ${BLOCK_HEADING}`}>Часы работы</h2>
        {dayRows.length > 0 ? (
          <ul className="max-w-[560px] rounded-[24px] bg-[#F6F1E9] px-5 py-2">
            {dayRows.map((row, i) => {
              const [dayLabel, ...rest] = row.split(":");
              const isToday = (new Date().getDay() + 6) % 7 === i; // Mon=0
              return (
                <li key={i} className={`flex justify-between gap-4 py-2.5 text-[16px] ${isToday ? "font-semibold text-[#141210]" : "text-[#5C544B]"}`}>
                  <span>{DAY_FULL_NAMES[dayLabel.trim()] ?? dayLabel}</span>
                  <span className="tabular-nums">{rest.join(":").trim()}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="whitespace-pre-line text-[17px] leading-relaxed text-[#5C544B]">
            {isByAppointment ? noteLines.join("\n") : summary}
          </p>
        )}
      </div>
    </section>
  );
}
