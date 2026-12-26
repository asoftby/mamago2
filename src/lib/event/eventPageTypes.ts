/**
 * View model for the public event decision page (mamaGo 2.0).
 * Adapter layers map Prisma Activity / API payloads into this shape.
 */

import type { Intent } from "@/lib/intent";
import type { MediaGalleryItem } from "@/lib/media/galleryTypes";
import type { NormalizedPhone } from "@/lib/phones/normalizePhones";
import type { FaqItem } from "@/lib/faq/faqItems";
import type { CanonicalCtaObject } from "@/lib/cta-platform";

export type EventPageBreadcrumb = {
  label: string;
  href: string;
};

export type EventPageSession = {
  id: string;
  /** ISO 8601 */
  startsAt: string;
  /** Название сеанса (что показывают), если задано */
  title?: string;
  /** Optional per-session ticket destination; otherwise inherit the event CTA. */
  purchaseUrl?: string;
  /** Explicitly closed sale must not fall through to the event ticket URL. */
  purchaseClosed?: boolean;
};

export type EventPageMedia = {
  posterUrl: string;
  posterAlt: string;
  /** Intrinsic poster dimensions used to preserve its ratio before it loads. */
  posterWidth?: number;
  posterHeight?: number;
  /** 16:9 YouTube embed id — shown after poster. */
  trailerYoutubeId?: string;
  trailerLabel?: string;
  /** Vertical in-page embed — after trailer (e.g. Instagram reel or Shorts embed URL). */
  reel?: {
    label: string;
    iframeSrc: string;
  };
};

export type EventPageFactChip = {
  id: string;
  label: string;
};

export type EventPageVenue = {
  name: string;
  logoUrl?: string;
  address?: string;
  district?: string;
  metro?: string;
  landmark?: string;
  lat?: number;
  lng?: number;
  mapUrl?: string;
  routeUrl?: string;
  /** Публичная страница места (/{city}/places/{slug|id}) */
  placeHref?: string;
};

export type EventBookingSlot = {
  id: string;
  isoDate: string;
  startTime: string;
  endTime?: string;
  capacity?: number;
};

export type EventSimpleBookingData = {
  activityId: string;
  /** Для режима simple-booking — одна дата/время */
  date?: string;
  time?: string;
  /** Для режима time-slots — список доступных слотов */
  slots?: EventBookingSlot[];
  /** Подпись кнопки записи; по умолчанию «Записаться». */
  label?: string;
  /** Возрастное ограничение события — для мягкого предупреждения о возрасте детей. */
  ageRule?: import("@/lib/booking/bookingParticipants").EventAgeRule | null;
  /** Legacy events default to ALL. */
  seatMode?: import("@/lib/booking/eventSeatPolicy").EventSeatMode;
};

export type EventPageCtaConfig = {
  planLabel: string;
  buyLabel: string;
  saveLabel: string;
  /** URL для покупки/записи. Если не задан — кнопку "Купить билет" не показываем. */
  purchaseUrl?: string;
  /** Данные для записи через встроенную форму (режим simple-booking). */
  simpleBooking?: EventSimpleBookingData;
  /** Контактные телефоны события (свои или унаследованные от площадки). */
  phones?: NormalizedPhone[];
  /** Сайт события (из контактов мастера или площадки). */
  website?: { href: string; value: string };
  /** Соцсети события (из контактов мастера или площадки). */
  socialLinks?: Array<{ label: string; href: string; value: string }>;
};

export type EventPageSimilar = {
  id: string;
  title: string;
  imageUrl: string;
  /** Stored pixel size of `imageUrl`; null/undefined = unknown. */
  imageWidth?: number | null;
  imageHeight?: number | null;
  dateLabel?: string;
  /** Nearest upcoming session start (ISO) for SaveHeart / plan date. */
  dateISO?: string | null;
  dateEndISO?: string | null;
  priceLabel?: string;
  categoryLabel?: string;
  ageLabel?: string;
  href: string;
  ageFrom: number;
  ageTo: number;
  agePolicy?: import("@prisma/client").AgePolicy;
  /** Server-resolved cover CTA; null/undefined = no button (do not invent). */
  cta?: import("@/lib/event/eventCardCta").EventCardCta | null;
};

export type EventPageData = {
  id: string;
  /** SEO-slug для публичного URL; если нет — в ссылках используется id */
  slug?: string | null;
  citySlug: string;
  /** true, если все сессии/даты события уже в прошлом */
  isPastEvent: boolean;
  /** Раздел (Куда пойти / Занятия / …) — для хедера на странице публикации */
  discoveryIntent: Intent;
  /** Бэйдж «5+» из возрастных диапазонов — перед категорией в шапке решения. */
  ageFromBadge?: string;
  /** Child ages the event is for. Absent when unknown — never a default. */
  childAgeRange?: { from: number; to: number };
  categoryLabel?: string;
  categorySlug?: string;
  title: string;
  subtitle: string;
  /** Compact fact chips under title (age, duration, format, …). */
  factChips: EventPageFactChip[];
  /** Structured facts for “Что важно знать”. */
  importantFacts: { id: string; label: string; value: string }[];
  media: EventPageMedia;
  sessions: EventPageSession[];
  venue?: EventPageVenue;
  /** “Почему стоит пойти” — short bullets. */
  whyGo: string[];
  /** “Кому подойдёт”. */
  goodFit: string[];
  /** Long-form sections (expandable in UI). */
  about: {
    /** Short summary for preview (plain text) */
    summary: string;
    /** Full description (plain text, deprecated - use descriptionHtml) */
    full?: string;
    /** Full description as HTML from rich text editor */
    descriptionHtml?: string;
    /** Bullet points / highlights */
    highlights?: string[];
  };
  planDayLinks?: {
    nearbyHref?: string;
  };
  organizerNote?: string;
  organizer?: {
    name: string;
    unp?: string;
  };
  similar: EventPageSimilar[];
  /** Запуск рекомендаций, в котором записаны экспозиции «Похожих событий» (клиент сужает его до показанных). */
  similarRunId?: string | null;
  breadcrumbs: EventPageBreadcrumb[];
  priceLabel: string;
  /** Minutes; only when the organiser filled it in. */
  durationMinutes?: number;
  /** Numeric «from» price, only when the public label is built from it. */
  priceFromAmount?: number;
  priceDetails?: string;
  /**
   * Готовый к выводу HTML блока «Сколько это стоит»: поле «Подробнее о стоимости»
   * + старые строки priceItems, санитайзинг и символ BYN (см. priceNotesHtml.ts).
   */
  priceNotesHtml?: string;
  /** Registration / tickets utility copy. */
  bookingNotes?: string;
  faqItems?: FaqItem[];
  cta: EventPageCtaConfig;
  resolvedCta?: CanonicalCtaObject;
  /**
   * Медиа-галерея под cover image: Reels (первой) + дополнительные фото события.
   * Пустой массив или undefined → блок не отображается.
   */
  galleryItems?: MediaGalleryItem[];
  /** @deprecated используйте galleryItems — Reels попадает туда первым */
  reelsUrl?: string;
  /** Редактирование в `/editor/event/...` — только для владельца (сервер подставляет href). */
  ownerEditHref?: string;
  /** Owner preview: label above the page (e.g. moderation status). */
  previewBannerLabel?: string;
  /** Hide publication stats (owner preview). */
  hidePublicationStats?: boolean;
};
