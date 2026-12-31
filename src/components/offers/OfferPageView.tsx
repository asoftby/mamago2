"use client";

import { BookedStateLink } from "@/components/request/BookedState";
import { pickDisplayedBooking, toBookedState, type BookedState, type OwnEventBooking } from "@/lib/event/ownEventBooking";
import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import "@/styles/event-page.css";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isPartyProductType } from "@/lib/birthday/partyOfferCta";
import { OwnerOfferEditDropdown } from "./OwnerOfferEditDropdown";
import { publicOfferPriceLabel } from "./publicOfferPriceLabel";
import { PublicOfferContent } from "./PublicOfferContent";
import { PUBLICATION_PAGE_CLASS } from "@/components/publication-page/PublicationPageLayout";
import { Container } from "@/components/ui/Container";
import { OfferHero } from "./OfferHero";
import { OfferEditorialInsights } from "./OfferEditorialInsights";
import { OfferSchedule } from "./OfferSchedule";
import { OfferAccordion } from "./OfferAccordion";
import { OfferPlace } from "./OfferPlace";
import { OfferPromoCta } from "./OfferPromoCta";
import { CampShiftBookingOverlay } from "./CampShiftBookingOverlay";
import { ClassBookingOverlay } from "./ClassBookingOverlay";
import { ClassDecision } from "./class-card/ClassDecision";
import type { ClassSlot } from "@/lib/offers/classUpcoming";
import { ClassRequestOverlay } from "./class-card/ClassRequestOverlay";
import { Button } from "@/components/ui/button";
import type { ClassCard, ClassCardGroup } from "@/lib/offers/classCard";
import { EventStickyActionBar } from "@/components/event-page/EventStickyActionBar";
import { hasReachableOfferPrimaryAction, offerStickyPriceSuffix, resolveClassRequestFallback } from "./offerPrimaryAction";
import type { OfferPageData, OfferScheduleItem, ShiftCtaContext } from "@/lib/offer/offerPageTypes";
import {
  SaveToPlanModal,
  type SaveScenario,
  type SaveToPlanResult,
} from "@/components/activity/SaveToPlanModal";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { persistIdeaCollectionSelection } from "@/features/save/persistIdeaCollectionSelection";
import { toast } from "@/lib/toast";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { planAddUndo, readPlanRestore, toastRemovedFromPlan } from "@/lib/my-plan/planUndo";
import { CallModal } from "@/components/shared/CallModal";
import { FaqSection } from "@/components/public/FaqSection";
import { DirectRequestCta } from "@/components/direct/DirectRequestCta";
import { AddOfferToWishlist } from "@/features/wishlist/components/AddOfferToWishlist";
import { postAnalyticsEvent } from "@/lib/analytics/client";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { useRegisterHeaderSaveAction } from "@/contexts/PublicationIntentContext";
import { shouldFetchOwnSaveStatus } from "@/features/save/saveStatusFetchGuard";
import { parsePriceData } from "@/lib/priceItems";
import { RelatedOffersCarousel } from "./RelatedOffersCarousel";

export interface OfferDirectCtaInfo {
  offerId: string;
  publicationTitle: string;
  brandName: string;
}

export interface OfferPageViewProps {
  /** Public routes opt in; owner preview keeps its existing layout and fallbacks. */
  presentation?: "preview" | "public";
  /** Show "В список желаний" on the public page (wishlist feature flag, resolved on the server). */
  wishlistEnabled?: boolean;
  otherOffers?: Array<{ id: string; title: string; href: string; image: string | null; price: string | null }>;
  data: OfferPageData;
  publicReviews?: React.ReactNode;
  isPrimaryLoading?: boolean;
  isSecondaryLoading?: boolean;
  isInPlan?: boolean;
  isAuthenticated?: boolean;
  canEditOffer?: boolean;
  onPrimary?: () => void;
  onSecondary?: () => void;
  onSave?: () => void;
  onShiftCta?: (ctx: ShiftCtaContext) => void;
  sectionNotes?: {
    place?: string;
  };
  /** Direct "Отправить заявку" CTA — omitted when the offer has no resolvable owning Business (rule 5). */
  direct?: OfferDirectCtaInfo;
  /** Группы, педагоги и тарифы занятия (только публичная страница занятия). */
  classCard?: ClassCard | null;
}

type LocalOfferSaveState = {
  kind: "plan";
  dateISO?: string | null;
  shiftId?: string | null;
};

function parseShiftDateToIso(value?: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function mapItemToShiftContext(item: OfferScheduleItem): ShiftCtaContext {
  return {
    shiftId: item.id,
    title: item.title,
    dateFrom: item.dateFrom,
    dateTo: item.dateTo,
    price: item.price,
    ageRange: item.ageRange,
    promotionDetails: item.promotionDetails,
  };
}

function sortShiftContextsByNearest(shifts: ShiftCtaContext[]): ShiftCtaContext[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const toTimestamp = (value?: string | null) => {
    const iso = parseShiftDateToIso(value);
    if (!iso) return Number.POSITIVE_INFINITY;
    return new Date(`${iso}T00:00:00`).getTime();
  };

  return [...shifts].sort((a, b) => {
    const aTs = toTimestamp(a.dateFrom);
    const bTs = toTimestamp(b.dateFrom);
    const aPast = aTs < today.getTime();
    const bPast = bTs < today.getTime();
    if (aPast !== bPast) return aPast ? 1 : -1;
    return aTs - bTs;
  });
}

export function OfferPageView({
  data,
  presentation = "preview",
  publicReviews,
  wishlistEnabled = false,
  isPrimaryLoading,
  isSecondaryLoading,
  canEditOffer = false,
  onPrimary,
  onSave,
  onShiftCta,
  sectionNotes,
  otherOffers = [],
  direct,
  classCard = null,
}: OfferPageViewProps) {
  const { isAuthenticated } = useAuthMe();
  const ctaRef = useRef<HTMLElement | null>(null);
  const [localSave, setLocalSave] = useState<LocalOfferSaveState | null>(null);
  const [planItemId, setPlanItemId] = useState<string | null>(null);
  const [bookingShift, setBookingShift] = useState<ShiftCtaContext | null>(null);
  const [classBookingOpen, setClassBookingOpen] = useState(false);
  const [classBookingGroupId, setClassBookingGroupId] = useState<string | null>(null);
  const [classSlot, setClassSlot] = useState<ClassSlot | null>(null);
  const [classFormOpen, setClassFormOpen] = useState(false);
  const takesClassRequests = classCard?.action === "REQUEST";
  const router = useRouter();
  // A party offer with a builder link is ordered there, never as a class or a Direct
  // request. Without the link (builder off, or an add-on) its own settings apply.
  const isPartyOffer = isPartyProductType(data.productType);
  const partyHref = isPartyOffer ? data.partyBuilderHref ?? null : null;
  const isClassOffer = !partyHref && (data.productType === "REGULAR_ACTIVITY" ||
    data.productType === "ONE_TIME_ACTIVITY" || data.offerType === "REGULAR");
  // Онлайн-запись выключена: обычное обращение к бизнесу, не booking.
  const classRequestFallback = resolveClassRequestFallback({ isClassOffer, hasDirectRequest: Boolean(direct), action: classCard?.action });
  const takesRequestInstead = classRequestFallback === "BOOKING";
  const takesDirectClassRequest = classRequestFallback === "DIRECT";
  const [messageOpen, setMessageOpen] = useState(false);
  const stickyPriceSuffix = offerStickyPriceSuffix({ isPartyOffer, isClassOffer, priceUnit: data.pricing.priceUnit });
  const [saveTargetShift, setSaveTargetShift] = useState<ShiftCtaContext | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [isIdeaSaved, setIsIdeaSaved] = useState(false);
  const [inBirthdaySaved, setInBirthdaySaved] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);

  // Свои заявки и диалог по этому предложению: приходят тем же запросом, что и «В план».
  const [ownBookings, setOwnBookings] = useState<OwnEventBooking[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);

  const loadIdeaStatus = useCallback(async () => {
    if (!shouldFetchOwnSaveStatus(isAuthenticated)) {
      setIsIdeaSaved(false);
      setInBirthdaySaved(false);
      setLocalSave(null);
      setPlanItemId(null);
      setOwnBookings([]);
      setThreadId(null);
      return;
    }
    try {
      const res = await fetch(`/api/save/status?offerId=${data.id}`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const json = await res.json();
      setIsIdeaSaved(Boolean(json.isIdea));
      setInBirthdaySaved(Boolean(json.inBirthday));
      setOwnBookings(Array.isArray(json.ownBookings) ? json.ownBookings : []);
      setThreadId(typeof json.threadId === "string" ? json.threadId : null);
      setPlanItemId(typeof json.planItemId === "string" ? json.planItemId : null);
      setLocalSave(json.inPlan ? { kind: "plan", dateISO: json.planDate ?? null } : null);
    } catch {
      // ignore auth/network errors for guests
    }
  }, [data.id, isAuthenticated]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadIdeaStatus();
    });
  }, [loadIdeaStatus]);

  const shiftDateOptions = useMemo(() => {
    return (data.schedule?.items ?? [])
      .map((item) => parseShiftDateToIso(item.dateFrom))
      .filter((value): value is string => Boolean(value));
  }, [data.schedule?.items]);

  const shiftOptions = useMemo(() => {
    if (data.schedule?.type !== "shifts") return [];
    return sortShiftContextsByNearest(data.schedule.items.map(mapItemToShiftContext));
  }, [data.schedule]);

  const stickyPriceLabel = useMemo(() => {
    const p = data.pricing;
    const amount = (p.priceDisplay || "").trim();
    if (amount) {
      const unit = normalizeUiCurrencyText(p.priceUnit || "");
      return unit ? `${amount} ${unit}` : amount;
    }
    const fallback = (p.singlePrice || p.priceFrom || "").replace(/^от\s+/i, "").trim();
    return normalizeUiCurrencyText(fallback);
  }, [data.pricing]);

  const stickySessionLine = useMemo(() => {
    const nearest = shiftOptions[0];
    if (!nearest?.dateFrom) return undefined;
    return nearest.dateTo
      ? `${nearest.dateFrom} — ${nearest.dateTo}`
      : nearest.dateFrom;
  }, [shiftOptions]);

  const saveScenario: SaveScenario = useMemo(() => {
    const target = saveTargetShift;
    const targetIso = parseShiftDateToIso(target?.dateFrom);
    return {
      kind: "quickdate",
      title: target?.title || data.title,
      ticket: {
        title: target?.title || data.title,
        imageUrl: data.media.posterUrl || data.media.gallery[0]?.url,
        venue: data.place?.name,
        address: data.place?.address,
        priceMode: target?.price
          ? "EXACT"
          : data.pricing.priceMode === "FREE"
          ? "FREE"
          : data.pricing.priceMode === "FROM" || data.pricing.priceMode === "RANGE"
            ? "FROM"
            : data.pricing.priceMode === "EXACT"
              ? "EXACT"
              : "UNKNOWN",
        priceValue: target?.price || data.pricing.priceFrom || data.pricing.singlePrice || data.pricing.priceDisplay,
        priceLabel: target?.price || stickyPriceLabel,
      },
      eventPlanDateISO: targetIso ?? undefined,
      eventPlanDateOptions: targetIso ? [targetIso] : shiftDateOptions,
    };
  }, [data, saveTargetShift, shiftDateOptions, stickyPriceLabel]);

  const openBookingForShift = useCallback((ctx: ShiftCtaContext) => {
    setBookingShift(ctx);
  }, []);

  const openSaveForShift = useCallback((ctx?: ShiftCtaContext | null) => {
    setSaveTargetShift(ctx ?? null);
    setSaveModalOpen(true);
  }, []);

  const handlePrimary = useCallback(() => {
    void postAnalyticsEvent({
      eventType: "CTA_CLICK",
      entityType: "OFFER",
      entityId: data.id,
      vertical: "CITY",
      citySlug: data.citySlug,
      meta: { source: "detail", targetAction: "primary" },
    });
    if (partyHref) {
      router.push(partyHref);
      return;
    }
    if (data.hasPrimaryAction === false) return;
    if (data.classSlotBookingEnabled) {
      setClassBookingOpen(true);
      return;
    }
    if (takesClassRequests) {
      setClassFormOpen(true);
      return;
    }
    if (data.resolvedCta?.actionKind === "EXTERNAL") {
      const url = data.resolvedCta.externalTarget?.href;
      if (url && typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (takesRequestInstead) {
      setClassFormOpen(true);
      return;
    }
    if (takesDirectClassRequest) {
      setMessageOpen(true);
      return;
    }
    if (onPrimary) {
      onPrimary();
      return;
    }
    const nearestShift = shiftOptions[0] ?? null;
    if (nearestShift) {
      openBookingForShift(nearestShift);
      return;
    }
    const phones = data.cta.phones ?? [];
    if (phones.length > 1) {
      setCallModalOpen(true);
      return;
    }
    const phone = data.cta.phone?.replace(/[^\d+]/g, "");
    if (phone && typeof window !== "undefined") {
      window.location.href = `tel:${phone}`;
      return;
    }
    toast.error("Организатор пока не подключил приём заявок. Попробуйте связаться с ним позже.");
  }, [data.citySlug, data.cta.phone, data.cta.phones, data.hasPrimaryAction, data.classSlotBookingEnabled, data.id, data.resolvedCta, onPrimary, openBookingForShift, partyHref, takesClassRequests, takesRequestInstead, takesDirectClassRequest, router, shiftOptions]);

  // Кнопка «Записаться» на карточке ведёт сюда с ?book=1: открываем то же окно, что и кнопка страницы.
  const primaryRef = useRef(handlePrimary);
  useEffect(() => { primaryRef.current = handlePrimary; }, [handlePrimary]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("book") !== "1") return;
    const timer = setTimeout(() => {
      url.searchParams.delete("book");
      window.history.replaceState(window.history.state, "", url);
      // Внешнюю страницу без нажатия браузер не откроет.
      if (data.resolvedCta?.actionKind !== "EXTERNAL") primaryRef.current();
    }, 0);
    return () => clearTimeout(timer);
  }, [data.resolvedCta]);

  const handleStickyPrimary = useCallback(() => {
    // Sticky bar renders a real external anchor; the browser follows it.
    // Do not open a second tab from the shared click handler.
    if (!partyHref && !data.classSlotBookingEnabled && data.resolvedCta?.actionKind === "EXTERNAL") {
      void postAnalyticsEvent({ eventType: "CTA_CLICK", entityType: "OFFER",
        entityId: data.id, vertical: "CITY", citySlug: data.citySlug,
        meta: { source: "detail", targetAction: "external" } });
      return;
    }
    handlePrimary();
  }, [data.citySlug, data.classSlotBookingEnabled, data.id, data.resolvedCta, handlePrimary, partyHref]);

  const handleSave = useCallback(() => {
    if (onSave) {
      onSave();
      return;
    }
    openSaveForShift(null);
  }, [onSave, openSaveForShift]);

  const handleShiftCta = useCallback((ctx: ShiftCtaContext) => {
    if (data.hasPrimaryAction === false || data.resolvedCta?.actionKind === "EXTERNAL") {
      handlePrimary();
      return;
    }
    if (onShiftCta) {
      onShiftCta(ctx);
      return;
    }
    openBookingForShift(ctx);
  }, [data.hasPrimaryAction, data.resolvedCta, handlePrimary, onShiftCta, openBookingForShift]);

  const handleItemCta = useCallback(() => {
    handlePrimary();
  }, [handlePrimary]);

  const handleSavePersist = useCallback((result: SaveToPlanResult) => {
    if (result.action === "cancel") return;
    if (result.action === "remove-plan") {
      const id = planItemId ?? result.planItemId;
      if (!id) return;
      void fetch(`/api/save/plan?planItemId=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" })
        .then(async (res) => {
          if (!res.ok) throw new Error("offer_plan_remove_failed");
          const restore = await readPlanRestore(res);
          const changed = () => window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "offer", id: data.id } }));
          setLocalSave(null);
          setPlanItemId(null);
          changed();
          toastRemovedFromPlan(restore, () => {
            setLocalSave(restore ? { kind: "plan", dateISO: restore.date } : null);
            void loadIdeaStatus();
            changed();
          });
        })
        .catch(() => toast.error("Не удалось удалить из плана"));
      return;
    }

    if (result.action === "remove-idea") {
      void fetch(`/api/save/idea?offerId=${data.id}`, {
        method: "DELETE",
        credentials: "include",
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("offer_idea_remove_failed");
          setIsIdeaSaved(false);
          window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "offer", id: data.id } }));
          toast("Убрано из идей", { duration: 2500 });
        })
        .catch(() => {
          toast.error("Не получилось убрать предложение из идей");
        });
      return;
    }

    if (result.action === "ideas") {
      void fetch("/api/save/idea", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ offerId: data.id }),
      })
        .then(async (res) => {
          if (res.status === 401) {
            toast.error("Нужно войти в аккаунт, чтобы сохранить предложение в идеи");
            return;
          }
          if (!res.ok) throw new Error("offer_idea_save_failed");
          setIsIdeaSaved(true);
          window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "offer", id: data.id } }));
          await persistIdeaCollectionSelection(result, { offerId: data.id });
        })
        .catch(() => {
          toast.error("Не получилось сохранить предложение в идеи или коллекцию");
        });
      return;
    }

    if (result.action !== "plan") return;
    if (!result.dateISO) {
      toast.error("Выберите дату для семейного плана");
      return;
    }
    void fetch("/api/save/plan", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offerId: data.id, date: result.dateISO, selectedPersonaIds: result.selectedPersonaIds }),
    }).then(async (response) => {
      if (!response.ok) throw new Error("offer_plan_save_failed");
      setLocalSave({ kind: "plan", dateISO: result.dateISO });
      window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "offer", id: data.id } }));
      void loadIdeaStatus();
      const previous = localSave?.kind === "plan" ? { date: localSave.dateISO ?? null } : null;
      toastAddedToPlan(result.dateISO, {
        time: result.time,
        name: data.title,
        undo: planAddUndo({
          response: await response.json().catch(() => null),
          target: { offerId: data.id },
          previous,
          date: result.dateISO,
          onDone: () => {
            setLocalSave(previous?.date ? { kind: "plan", dateISO: previous.date } : null);
            void loadIdeaStatus();
          },
        }),
      });
    }).catch(() => toast.error("Не удалось добавить предложение в «Мой план»"));
  }, [data.id, data.title, planItemId, loadIdeaStatus, localSave]);

  // A primary button must lead somewhere. Without slots, a link, a request form, shifts or a
  // phone the click could only show an error, so the button is not offered at all.
  const hasReachablePrimaryAction = hasReachableOfferPrimaryAction({
    data, partyHref, isClassOffer, hasDirectRequest: classRequestFallback !== null,
    hasCustomPrimary: Boolean(onPrimary) || takesClassRequests, shiftCount: shiftOptions.length,
  });
  const actionData = hasReachablePrimaryAction || data.hasPrimaryAction === false
    ? data : { ...data, hasPrimaryAction: false };

  const requestWindowOpen = classBookingOpen || classFormOpen || messageOpen || Boolean(bookingShift);
  const requestWindowWasOpen = useRef(false);
  useEffect(() => {
    if (requestWindowWasOpen.current && !requestWindowOpen) queueMicrotask(() => { void loadIdeaStatus(); });
    requestWindowWasOpen.current = requestWindowOpen;
  }, [requestWindowOpen, loadIdeaStatus]);

  const isSaved = isIdeaSaved || Boolean(localSave) || inBirthdaySaved;
  useRegisterHeaderSaveAction(isSaved, handleSave, data.title, { entityNoun: "предложением" });
  const isPlanSaved = localSave?.kind === "plan";
  const planDate = localSave?.kind === "plan" ? localSave.dateISO ?? null : null;

  const directSlot = direct && !partyHref && !isClassOffer && data.offerType !== "REGULAR" && !data.classSlotBookingEnabled &&
    data.hasPrimaryAction !== false && data.resolvedCta?.actionKind !== "EXTERNAL" ? (
      <DirectRequestCta
        publicationRef={{ publicationType: "OFFER", offerId: direct.offerId }}
        publicationTitle={direct.publicationTitle}
        brandName={direct.brandName}
        open={messageOpen}
        onOpenChange={setMessageOpen}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-full border border-[rgba(20,18,16,0.18)] bg-transparent text-[15px] font-semibold text-[#141210] transition-colors hover:border-[#141210]"
      >
        Отправить заявку
      </DirectRequestCta>
    ) : null;
  const isPublicPage = presentation === "public";
  const ownBooking = pickDisplayedBooking(ownBookings, new Date());
  // Праздник оформляется в конструкторе — там статус свой.
  const booked: BookedState | null = partyHref ? null
    : ownBooking ? toBookedState(ownBooking)
    : threadId ? { text: "Заявка отправлена — ждём ответа", shortText: "Заявка отправлена", href: `/me/direct/${threadId}` }
    : null;
  const renderGroupCta = (group: ClassCardGroup | null) => booked ? <BookedStateLink state={booked} className="w-full" /> : hasReachablePrimaryAction ? (
    <Button type="button" className="rounded-full" onClick={() => {
      setClassBookingGroupId(group?.id || null);
      handlePrimary();
    }}>
      {data.resolvedCta?.actionKind === "EXTERNAL" ? "Записаться на сайте" : "Отправить заявку"}
    </Button>
  ) : null;
  const PageContainer = isPublicPage ? Fragment : "div";
  const hasSupportingContent = Boolean(
    (!isPublicPage && data.place) || otherOffers.length ||
    (hasReachablePrimaryAction && data.promoCta),
  );
  const placeBlock = data.place ? (
    <>
      <OfferSectionNote text={sectionNotes?.place} />
      <OfferPlace place={data.place} citySlug={data.citySlug} />
    </>
  ) : null;

  return (
    <main className={isPublicPage ? PUBLICATION_PAGE_CLASS : "ep-surface min-h-screen"}>
      <PageContainer {...(presentation === "preview" ? { className: "mx-auto max-w-[1200px] space-y-16 px-4 py-8 sm:px-6 lg:space-y-24 lg:px-8 lg:py-12" } : {})}>
        {presentation === "public" ? (
          <>
          <PublicOfferContent
            data={actionData}
            canEditOffer={canEditOffer}
            isPrimaryLoading={isPrimaryLoading}
            isSaved={isSaved}
            priceLabel={stickyPriceLabel}
            sessionLine={stickySessionLine}
            onPrimary={handlePrimary}
            onSave={handleSave}
            onShiftCta={handleShiftCta}
            onSaveShift={openSaveForShift}
            onItemCta={handleItemCta}
            classGroupsSlot={classCard && classCard.groups.length > 0
              ? <ClassDecision card={classCard} groupId={classBookingGroupId} onGroupChange={setClassBookingGroupId}
                  slot={classSlot} onSlotChange={setClassSlot} renderCta={renderGroupCta} /> : undefined}
            classPricesShown={Boolean(classCard?.groups.length) &&
              classCard!.groups.every((group) => group.tariffs.length > 0 || Boolean(group.priceFrom))}
            ctaRef={ctaRef}
            directSlot={booked ? null : directSlot}
            booked={booked}
            ownerEditSlot={canEditOffer ? <OwnerOfferEditDropdown offerId={data.id} offerType={data.offerType} productType={data.productType} /> : undefined}
            afterAbout={<>
              {placeBlock}
              {publicReviews}
            </>}
          />
          </>
        ) : (
          <>
            <OfferHero
              data={actionData}
              canEditOffer={canEditOffer}
              isPrimaryLoading={isPrimaryLoading}
              isSecondaryLoading={isSecondaryLoading}
              isInPlan={isPlanSaved}
              isSaved={isSaved}
              onPrimary={handlePrimary}
              onSave={handleSave}
              ctaRef={ctaRef}
              directSlot={directSlot}
            />

            <OfferEditorialInsights data={data} />

            {data.openingHours && (
              <section aria-label="Режим работы предложения" className="border-y border-gray-200 py-5">
                <h2 className={`mb-3 ${BLOCK_HEADING}`}>Режим работы</h2>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-700">
                  {data.openingHours.lines.map((line) => <span key={line}>{line}</span>)}
                </div>
                {data.openingHours.closedDates.length > 0 && (
                  <p className="mt-3 text-sm text-gray-500">
                    Выходные даты: {data.openingHours.closedDates.map((date) =>
                      date.split("-").reverse().join(".")).join(", ")}
                  </p>
                )}
              </section>
            )}

            <OfferAccordion data={data} />

            <FaqSection items={data.faqItems} />

            {data.schedule && data.schedule.items.length > 0 && (
              <OfferSchedule
                type={data.schedule.type}
                items={data.schedule.items}
                onShiftCta={handleShiftCta}
                onSaveShift={openSaveForShift}
                onItemCta={handleItemCta}
              />
            )}

          </>
        )}

        {wishlistEnabled && isPublicPage ? (
          <div className="flex justify-center lg:justify-start">
            <AddOfferToWishlist offerId={data.id} title={data.title} />
          </div>
        ) : null}

        {(!isPublicPage || hasSupportingContent) && <OfferSupportingContentContainer publicPage={presentation === "public"}>
        {!isPublicPage && placeBlock}

        {otherOffers.length > 0 && (
          <RelatedOffersCarousel offers={otherOffers} citySlug={data.citySlug} />
        )}

        {hasReachablePrimaryAction && !booked && data.promoCta && <OfferPromoCta {...data.promoCta} onPrimary={handlePrimary} />}
        </OfferSupportingContentContainer>}
      </PageContainer>

      <EventStickyActionBar
        ctaRef={ctaRef}
        sessionLine={stickySessionLine}
        priceLabel={presentation === "public" ? publicOfferPriceLabel(data.pricing, stickyPriceLabel) : stickyPriceLabel}
        primaryLabel={data.cta.primaryLabel}
        primaryHref={!partyHref && !data.classSlotBookingEnabled && data.resolvedCta?.actionKind === "EXTERNAL"
          ? data.resolvedCta.externalTarget?.href : undefined}
        priceSuffix={stickyPriceSuffix}
        hasPurchaseUrl={hasReachablePrimaryAction && !booked}
        bookedState={booked}
        onPrimary={handleStickyPrimary}
        isPrimaryLoading={isPrimaryLoading}
        onPlan={handleSave}
        isPlanned={isSaved}
      />

      {takesDirectClassRequest && direct ? (
        <DirectRequestCta
          publicationRef={{ publicationType: "OFFER", offerId: direct.offerId }}
          publicationTitle={direct.publicationTitle}
          brandName={direct.brandName}
          open={messageOpen}
          onOpenChange={setMessageOpen}
        />
      ) : null}
      <ClassBookingOverlay
        open={classBookingOpen}
        onOpenChange={setClassBookingOpen}
        initialGroupId={classBookingGroupId ?? undefined}
        offerId={data.id}
        offerTitle={data.title}
        onRequestInstead={takesRequestInstead ? () => { setClassBookingOpen(false); setClassFormOpen(true); } : undefined}
        tariffs={parsePriceData(data.pricing.rawPriceItems).items}
      />

      {classCard && (takesClassRequests || takesRequestInstead) ? (
        <ClassRequestOverlay
          open={classFormOpen}
          onOpenChange={setClassFormOpen}
          card={classCard}
          groupId={classBookingGroupId}
          slot={classSlot}
        />
      ) : null}

      <CampShiftBookingOverlay
        open={Boolean(bookingShift)}
        onOpenChange={(open) => {
          if (!open) setBookingShift(null);
        }}
        offerId={data.id}
        offerTitle={data.title}
        shift={bookingShift}
        shifts={shiftOptions}
      />

      <SaveToPlanModal
        open={saveModalOpen}
        onOpenChange={(open) => {
          setSaveModalOpen(open);
          if (!open) {
            setSaveTargetShift(null);
            void loadIdeaStatus();
          }
        }}
        scenario={saveScenario}
        collectionTarget={{ offerId: data.id }}
        birthdayOfferId={data.id}
        onConfirm={handleSavePersist}
        isIdea={isIdeaSaved}
        inPlan={isPlanSaved}
        planDate={planDate}
        planItemId={planItemId}
        planStartsAt={null}
      />

      <CallModal
        open={callModalOpen}
        onOpenChange={setCallModalOpen}
        phones={data.cta.phones ?? []}
        subtitle={data.title}
      />
    </main>
  );
}

function OfferSectionNote({ text }: { text?: string }) {
  if (!text) return null;

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
      {text}
    </div>
  );
}

function OfferSupportingContentContainer({ publicPage, children }: { publicPage: boolean; children: React.ReactNode }) {
  return publicPage ? <Container className="space-y-9 pb-9">{children}</Container> : <>{children}</>;
}
