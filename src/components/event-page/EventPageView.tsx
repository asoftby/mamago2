"use client";

import "@/styles/event-page.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRegisterHeaderSaveAction, useSetPublicationIntent } from "@/contexts/PublicationIntentContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { matchesSelectedPersonaAudience } from "@/lib/discovery/audienceEligibility";
import { toast } from "@/lib/toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { PlanBookingOccurrence } from "@/lib/event/planBookingOccurrence";
import type { EventPageData, EventPageSession } from "@/lib/event/eventPageTypes";
import { formatRuSessionHero } from "@/lib/event/eventPageFormat";
import { formatHHMM } from "@/lib/formatters/date";
import { isFavorite, toggleFavorite } from "@/lib/favorites";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { shouldFetchOwnSaveStatus, shouldRefetchAfterFlowClose } from "@/features/save/saveStatusFetchGuard";
import { LocationBlock } from "@/components/shared/LocationBlock";
import { EventPriceNotes } from "@/components/event-page/EventPriceNotes";
import { EventRichDescription } from "./EventRichDescription";
import { resolveSessionPurchaseUrl } from "@/lib/event/resolveSessionPurchaseUrl";
import { EventDecisionPanel, EventHeading } from "./EventDecisionPanel";
import { EventSessionSelector } from "./EventSessionSelector";
import { EventStickyActionBar } from "./EventStickyActionBar";
import {
  bookingForSession,
  bookingStateShortText,
  bookingStateText,
  MY_BOOKINGS_HREF,
  pickDisplayedBooking,
  type OwnEventBooking,
} from "@/lib/event/ownEventBooking";
import { EventSimpleBookingModal } from "./EventSimpleBookingModal";
import { SimilarEventsSection } from "./SimilarEventsSection";
import { FaqSection } from "@/components/public/FaqSection";
import { EventWhyGo } from "./EventWhyGo";
import { EventGoodFit } from "./EventGoodFit";
import { PublicationMediaColumn } from "@/components/media/PublicationMediaColumn";
import { PublicationStatsPanel } from "@/components/publication-stats";
import { postAnalyticsEvent } from "@/lib/analytics/client";
import { Container } from "@/components/ui/Container";
import { PublicationPageLayout } from "@/components/publication-page/PublicationPageLayout";
import { PublicationHeroLayout } from "@/components/publication-page/PublicationHeroLayout";
import { PublicationFactsStrip } from "@/components/publication-page/PublicationFactsStrip";
import { PublicationAboutSection } from "@/components/publication-page/PublicationAboutSection";
import { PublicationSection } from "@/components/publication-page/PublicationSection";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { getEventSaveStatusLabel } from "@/lib/event/eventSaveStatusLabel";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { addLinkedEventToPlan } from "@/lib/my-plan/addLinkedEventToPlan";
import { useUpcomingSessions } from "./useUpcomingSessions";
import { formatVenueAddressForPublicDisplay } from "@/lib/event/formatVenueAddressForDisplay";

/* ── Helpers ──────────────────────────────────────────────── */

function venueOneLine(data: EventPageData): string | undefined {
  const v = data.venue;
  if (!v) return undefined;
  const parts = [v.name, v.address].filter(Boolean);
  return parts.join(" · ");
}

function pluralizeRu(count: number, forms: [string, string, string]): string {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;

  if (mod100 >= 11 && mod100 <= 14) return forms[2];
  if (mod10 === 1) return forms[0];
  if (mod10 >= 2 && mod10 <= 4) return forms[1];
  return forms[2];
}

function formatSessionCount(count: number): string {
  return `${count} ${pluralizeRu(count, ["сеанс", "сеанса", "сеансов"])}`;
}

/* ── Marquee ticker ───────────────────────────────────────── */
function EventMarquee({ items }: { items: string[] }) {
  const row = [...items, ...items, ...items];
  return (
    <div
      className="overflow-hidden border-b border-[rgba(255,255,255,0.06)]"
      style={{ background: "#141210", color: "#FAF7F1" }}
    >
      <div
        className="ep-marquee-track flex whitespace-nowrap py-2.5"
        style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}
      >
        {row.map((t, i) => (
          <span key={i} className="inline-flex items-center gap-[18px] px-[18px]">
            <span style={{ opacity: 0.55 }}>{t}</span>
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#E86A3A]" />
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── About section ────────────────────────────────────────── */
function EventAboutEditorial({
  about,
  descriptionHtml,
}: {
  about: EventPageData["about"];
  descriptionHtml?: string;
}) {
  return (
    <PublicationAboutSection kicker="О событии" title="Описание события">
      {descriptionHtml ? (
        <EventRichDescription
          htmlContent={descriptionHtml}
          collapsedHeight={960}
          className="border-t-0 pt-0"
        />
      ) : about.summary ? (
        <p className="text-[20px] leading-[1.5] tracking-[-0.005em] text-[#141210]">
          {about.summary}
        </p>
      ) : null}

      {about.highlights && about.highlights.length > 0 && (
        <div className="mt-8 flex flex-wrap gap-2.5">
          {about.highlights.map((h, i) => (
            <span
              key={i}
              className="inline-flex h-7 items-center rounded-full border border-[rgba(20,18,16,0.18)] bg-[#FAF7F1] px-3 text-[13px] text-[#141210]"
            >
              {h}
            </span>
          ))}
        </div>
      )}
    </PublicationAboutSection>
  );
}

/* ── Location section ─────────────────────────────────────── */
function EventLocationEditorial({ venue }: { venue: NonNullable<EventPageData["venue"]> }) {
  return (
    <LocationBlock
      name={venue.name}
      logoUrl={venue.logoUrl}
      tagline={venue.landmark}
      address={formatVenueAddressForPublicDisplay(venue.address) || undefined}
      district={venue.district}
      metro={venue.metro}
      lat={venue.lat}
      lng={venue.lng}
      mapUrl={venue.mapUrl}
      routeUrl={venue.routeUrl}
      placeHref={venue.placeHref}
      className="!border-0"
    />
  );
}

function EventOrganizerLegal({ organizer }: { organizer: NonNullable<EventPageData["organizer"]> }) {
  return (
    <section className="py-8 md:py-10">
      <Container>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          <span
            className="shrink-0 text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]"
            style={{ fontFamily: "Menlo, monospace" }}
          >
            Организатор события
          </span>
          <span className="h-px min-w-6 flex-1 bg-[rgba(20,18,16,0.10)]" />
          <div className="flex basis-full flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] text-[rgba(20,18,16,0.60)] sm:basis-auto">
            <span className="font-medium text-[#141210]">{organizer.name}</span>
            {organizer.unp ? <span>УНП {organizer.unp}</span> : null}
          </div>
        </div>
      </Container>
    </section>
  );
}

/* ── Final CTA section ────────────────────────────────────── */
function EventFinalCta({
  priceLabel,
  buyLabel,
  planLabel,
  onBuy,
  onPlan,
  sessionTargetDate,
  purchaseUrl,
}: {
  priceLabel: string;
  buyLabel: string;
  planLabel: string;
  onBuy: () => void;
  onPlan: () => void;
  sessionTargetDate?: string;
  purchaseUrl?: string;
}) {
  const [daysLeft, setDaysLeft] = useState<number | null>(null);
  const [hoursLeft, setHoursLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!sessionTargetDate) return;
    const update = () => {
      const ms = Math.max(0, new Date(sessionTargetDate).getTime() - Date.now());
      setDaysLeft(Math.floor(ms / 86_400_000));
      setHoursLeft(Math.floor((ms % 86_400_000) / 3_600_000));
    };
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, [sessionTargetDate]);

  const dayWord =
    daysLeft === 1 ? "день" : daysLeft !== null && daysLeft < 5 ? "дня" : "дней";

  return (
    <section className="py-24 md:py-32">
      <Container>
        <div className="mx-auto max-w-[900px] text-center">
          {daysLeft !== null && (
            <span className="mb-4 block text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]">
              До события {daysLeft} {dayWord} · {hoursLeft} часов
            </span>
          )}
          <h2
            className="font-sans text-[clamp(52px,8vw,120px)] font-semibold leading-[0.95] tracking-[-0.025em] text-[#141210]"
          >
            Не пропустите
            <br />
            это{" "}
            событие.
          </h2>
          <p className="mx-auto mt-6 max-w-[520px] text-[19px] leading-[1.5] text-[#3A332B]">
            Купите билет за&nbsp;2&nbsp;минуты или отложите в&nbsp;план — мы&nbsp;напомним вечером накануне.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            {purchaseUrl && (
              <a
                href={purchaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onBuy}
                className="inline-flex h-16 items-center gap-2 rounded-full bg-[#E86A3A] px-7 text-[17px] font-semibold text-white transition-colors hover:bg-primary-hover active:translate-y-px"
              >
                {buyLabel}&nbsp;{renderCurrencyText(normalizeUiCurrencyText(priceLabel), { iconSize: "sm" })}
              </a>
            )}
            <button
              type="button"
              onClick={onPlan}
              className="inline-flex h-16 items-center rounded-full border border-[rgba(20,18,16,0.18)] px-7 text-[15px] font-semibold text-[#141210] transition-colors hover:border-[#141210]"
            >
              {planLabel}
            </button>
          </div>
          <p className="mt-5 text-[13px] text-[rgba(20,18,16,0.55)]">
            Билет приходит на e-mail · вход за&nbsp;30&nbsp;минут до&nbsp;начала
          </p>
        </div>
      </Container>
    </section>
  );
}

export function EventPageView({
  data,
  publicReviews,
}: {
  data: EventPageData;
  publicReviews?: React.ReactNode;
}) {
  const { isAuthenticated } = useAuthMe();
  const setPublicationIntent = useSetPublicationIntent();
  const ctaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPublicationIntent(data.discoveryIntent);
    return () => setPublicationIntent(null);
  }, [data.discoveryIntent, setPublicationIntent]);

  const sessions = useUpcomingSessions(data.sessions);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => data.sessions[0]?.id ?? null,
  );

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && sessions.some((s) => s.id === prev)) return prev;
      return sessions[0]?.id ?? null;
    });
  }, [sessions]);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [planBookingContext, setPlanBookingContext] = useState<(PlanBookingOccurrence & { planItemId: string }) | null>(null);
  const [planDateChooserOpen, setPlanDateChooserOpen] = useState(false);
  const [isPrimaryLoading, setIsPrimaryLoading] = useState(false);
  const [isSecondaryLoading, setIsSecondaryLoading] = useState(false);
  const hasOpenedSaveModalOnceRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState<{
    isIdea: boolean;
    inPlan: boolean;
    planDate: string | null;
    planStartsAt: string | null;
    planItemId: string | null;
  }>({
    isIdea: false,
    inPlan: false,
    planDate: null,
    planStartsAt: null,
    planItemId: null,
  });

  // Private: the signed-in user's own active booking requests (guests: always empty).
  const [ownBookings, setOwnBookings] = useState<OwnEventBooking[]>([]);
  const displayedBooking = useMemo(
    () => (isAuthenticated ? pickDisplayedBooking(ownBookings, new Date()) : null),
    [isAuthenticated, ownBookings],
  );
  const bookedState = useMemo(
    () =>
      displayedBooking
        ? {
            text: bookingStateText(displayedBooking),
            shortText: bookingStateShortText(displayedBooking),
            href: MY_BOOKINGS_HREF,
          }
        : null,
    [displayedBooking],
  );
  const getSessionBooking = useCallback(
    (sessionId: string) => (isAuthenticated ? bookingForSession(ownBookings, sessionId) : null),
    [isAuthenticated, ownBookings],
  );
  const hasOtherBookableSlot = useMemo(
    () => sessions.some((s) => !bookingForSession(ownBookings, s.id)),
    [sessions, ownBookings],
  );

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedId) ?? sessions[0],
    [sessions, selectedId],
  );

  const bookingSlots = data.cta.simpleBooking?.slots;
  const { bookableSessionIds, bookableDates } = useMemo(() => ({
    bookableSessionIds: new Set(bookingSlots?.filter((slot) => slot.startTime).map((slot) => slot.id)),
    bookableDates: new Set(bookingSlots?.filter((slot) => !slot.startTime).map((slot) => slot.isoDate)),
  }), [bookingSlots]);
  const getBookableSlotId = useCallback((session: EventPageSession) => {
    if (bookableSessionIds.has(session.id)) return session.id;
    if (bookableDates.size === 0) return undefined;
    const date = getLocalDateKey(new Date(session.startsAt));
    return bookableDates.has(date) ? date : undefined;
  }, [bookableSessionIds, bookableDates]);
  const initialBookingSlotId = selectedSession ? getBookableSlotId(selectedSession) ?? selectedId : selectedId;

  const sessionLineHero = selectedSession
    ? formatRuSessionHero(selectedSession.startsAt)
    : sessions.length === 0
      ? "Расписание уточняется"
      : undefined;

  const sessionLineSticky = selectedSession
    ? formatRuSessionHero(selectedSession.startsAt)
    : undefined;

  const venueShort = venueOneLine(data);

  const availablePlanDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      if (!s.startsAt) continue;
      const iso = getLocalDateKey(new Date(s.startsAt));
      if (iso) set.add(iso);
    }
    return Array.from(set).sort();
  }, [sessions]);

  const planSessionsByDate = useMemo(() => {
    const map: Record<string, Array<{ id: string; time: string; title?: string }>> = {};
    for (const session of sessions) {
      if (!session.startsAt) continue;
      const d = new Date(session.startsAt);
      const iso = getLocalDateKey(d);
      const time = formatHHMM(d);
      if (!map[iso]) map[iso] = [];
      map[iso].push({ id: session.id, time, ...(session.title ? { title: session.title } : {}) });
    }
    return map;
  }, [sessions]);

  const formatPlanDateRu = useCallback(
    (iso: string) =>
      new Date(`${iso}T12:00:00`).toLocaleDateString("ru-RU", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    [],
  );

  const saveQuickdateScenario = useMemo(() => {
    const base = {
      kind: "quickdate" as const,
      title: data.title,
      ticket: {
        title: data.title,
        imageUrl: data.media.posterUrl,
        venue: data.venue?.name,
        address: data.venue?.address,
        priceLabel: data.priceLabel,
      },
      eventPlanDateOptions: availablePlanDates,
      eventPlanSessionsByDate: planSessionsByDate,
    };
    if (availablePlanDates.length !== 1) return base;
    return { ...base, eventPlanDateISO: availablePlanDates[0]! };
  }, [availablePlanDates, data.media.posterUrl, data.priceLabel, data.title, data.venue, planSessionsByDate]);

  const loadSaveStatus = useCallback(async () => {
    if (!shouldFetchOwnSaveStatus(isAuthenticated)) {
      setSaveStatus({
        isIdea: false,
        inPlan: false,
        planDate: null,
        planStartsAt: null,
        planItemId: null,
      });
      setOwnBookings([]);
      return;
    }
    try {
      const res = await fetch(`/api/save/status?activityId=${data.id}`);
      if (!res.ok) return;
      const json = await res.json();
      setSaveStatus({
        isIdea: Boolean(json.isIdea),
        inPlan: Boolean(json.inPlan),
        planDate: json.planDate ?? null,
        planStartsAt: json.planStartsAt ?? null,
        planItemId: json.planItemId ?? null,
      });
      setOwnBookings(Array.isArray(json.ownBookings) ? json.ownBookings : []);
    } catch {
    }
  }, [data.id, isAuthenticated]);

  const handleBookingSuccess = useCallback(() => {
    void loadSaveStatus();
    window.dispatchEvent(new CustomEvent("publication-save-changed", {
      detail: { kind: "event", id: data.id },
    }));
  }, [data.id, loadSaveStatus]);

  useEffect(() => { void loadSaveStatus(); }, [loadSaveStatus]);
  useEffect(() => {
    if (saveModalOpen) {
      hasOpenedSaveModalOnceRef.current = true;
      return;
    }
    if (!shouldRefetchAfterFlowClose({ flowOpen: saveModalOpen, hasOpenedOnce: hasOpenedSaveModalOnceRef.current })) return;
    void loadSaveStatus();
  }, [saveModalOpen, loadSaveStatus]);

  const handlePlan = useCallback(() => {
    void postAnalyticsEvent({
      eventType: "CTA_CLICK",
      entityType: "EVENT",
      entityId: data.id,
      vertical: "CITY",
      citySlug: data.citySlug,
      meta: { source: "detail", section: "afisha", targetAction: "plan", isPlanned: saveStatus.inPlan },
    });
    setSaveModalOpen(true);
  }, [data.citySlug, data.id, saveStatus.inPlan]);

  useRegisterHeaderSaveAction(saveStatus.inPlan || saveStatus.isIdea, handlePlan, data.title);

  // «В план» on an event that needs pre-registration: the toast offers «Записаться» (decision 2026-12-08).
  const purchaseUrl = data.cta.purchaseUrl;
  const prebookAction = useCallback((planItemId: string | undefined, date: string, startsAt?: string | null) => {
    if (displayedBooking) return undefined;
    if (data.cta.simpleBooking && planItemId) return { onBook: () => {
      setPlanBookingContext({ planItemId, date, startsAt });
      setBookingModalOpen(true);
    } };
    if (purchaseUrl && data.cta.buyLabel === "Записаться") {
      return { onBook: () => { window.open(purchaseUrl, "_blank", "noopener,noreferrer"); } };
    }
    return undefined;
  }, [data.cta.buyLabel, data.cta.simpleBooking, displayedBooking, purchaseUrl]);

  const handleSaveToPlanConfirm = useCallback(
    async (result: SaveToPlanResult) => {
      setIsPrimaryLoading(true);
      try {
        if (result.action === "plan") {
          const res = await fetch("/api/save/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              activityId: data.id,
              date: result.dateISO,
              ...(result.selectedPersonaIds ? { selectedPersonaIds: result.selectedPersonaIds } : {}),
              activitySessionId: result.timeSlotId ?? null,
              ...(result.visibility ? { visibility: result.visibility } : {}),
              title: data.title,
              coverImageUrl: data.media.posterUrl,
            }),
          });
          if (!res.ok) throw new Error("plan_save_failed");
          const saved = await res.json() as { planItem?: { id?: string } };
          const savedSession = sessions.find(session => session.id === result.timeSlotId && getLocalDateKey(new Date(session.startsAt)) === result.dateISO);
          toastAddedToPlan(result.dateISO, prebookAction(saved.planItem?.id, result.dateISO, savedSession?.startsAt));
          requestPlanRefetchForDate(result.dateISO);
        } else if (result.action === "ideas") {
          const res = await fetch("/api/save/idea", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activityId: data.id }),
          });
          if (!res.ok) throw new Error("idea_save_failed");
          toast.success("Сохранено в идеи");
        } else if (result.action === "remove-idea") {
          const res = await fetch(`/api/save/idea?activityId=${data.id}`, { method: "DELETE" });
          if (!res.ok) throw new Error("idea_remove_failed");
          toast.success("Убрано из идей");
        } else if (result.action === "remove-plan") {
          const res = await fetch(`/api/save/plan?planItemId=${result.planItemId}`, { method: "DELETE" });
          if (!res.ok) throw new Error("plan_remove_failed");
          toast.success("Убрано из плана");
        }
        window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "event", id: data.id } }));
        await loadSaveStatus();
      } catch (error) {
        toast.error("Не получилось выполнить действие", { description: "Попробуйте еще раз" });
        throw error;
      } finally {
        setIsPrimaryLoading(false);
      }
    },
    [data.id, data.media.posterUrl, data.title, formatPlanDateRu, loadSaveStatus, prebookAction, sessions],
  );

  const addToPlanByDate = useCallback(
    async (dateISO: string) => {
      try {
        const res = await fetch("/api/save/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            activityId: data.id,
            date: dateISO,
            title: data.title,
            coverImageUrl: data.media.posterUrl,
          }),
        });
        if (!res.ok) throw new Error("plan_save_failed");
        await loadSaveStatus();
        requestPlanRefetchForDate(dateISO);
        const saved = await res.json() as { planItem?: { id?: string } };
        toastAddedToPlan(dateISO, prebookAction(saved.planItem?.id, dateISO));
      } catch {
        toast.error("Не получилось выполнить действие", { description: "Попробуйте еще раз" });
      }
    },
    [data.id, data.media.posterUrl, data.title, formatPlanDateRu, loadSaveStatus, prebookAction],
  );

  const handleBuy = useCallback((sessionId?: string) => {
    void postAnalyticsEvent({
      eventType: "CTA_CLICK",
      entityType: "EVENT",
      entityId: data.id,
      vertical: "CITY",
      citySlug: data.citySlug,
      meta: { source: "detail", section: "afisha", targetAction: "buy" },
    });
    // An outside ticket / registration link also keeps the event in the plan (never moves an existing item).
    if (!isAuthenticated) return;
    // Hero / sticky buttons pass their click event here, so only a string is a session id.
    const session = (typeof sessionId === "string" ? sessions.find((s) => s.id === sessionId) : undefined) ?? selectedSession;
    const dateISO = session?.startsAt ? getLocalDateKey(new Date(session.startsAt)) : availablePlanDates[0];
    if (!dateISO) return;
    addLinkedEventToPlan({
      activityId: data.id,
      dateISO,
      label: data.cta.buyLabel,
      sessionId: session?.id,
      startsAt: session?.startsAt ?? undefined,
      title: data.title,
      coverImageUrl: data.media.posterUrl,
      onAdded: () => { void loadSaveStatus(); requestPlanRefetchForDate(dateISO); },
    });
  }, [availablePlanDates, data.citySlug, data.cta.buyLabel, data.id, data.media.posterUrl, data.title,
    isAuthenticated, loadSaveStatus, saveStatus.inPlan, selectedSession, sessions]);

  const handleSave = useCallback(() => {
    const was = isFavorite(data.id);
    toggleFavorite(data.id);
    toast.success(was ? "Убрано из идей" : "Сохранено в идеи");
  }, [data.id]);

  const handlePlanSimilar = useCallback((id: string) => {
    toggleFavorite(id);
    toast.success("В план", { description: `Событие ${id} — заглушка действия.` });
  }, []);

  const handlePlanDayCta = useCallback(() => {
    if (availablePlanDates.length <= 1) {
      setSaveModalOpen(true);
      return;
    }
    setPlanDateChooserOpen(true);
  }, [availablePlanDates]);

  const selectedPurchaseUrl = resolveSessionPurchaseUrl(selectedSession, data.cta.purchaseUrl);
  const hasPurchaseUrl = Boolean(selectedPurchaseUrl);
  const hasSimpleBooking = Boolean(data.cta.simpleBooking);
  const saveStatusLabel = getEventSaveStatusLabel(saveStatus);
  const handleBook = useCallback(() => { setPlanBookingContext(null); setBookingModalOpen(true); }, []);
  // Сервер ранжирует по всей семье и не знает, кого пользователь выбрал в шапке («Я» / ребёнок / свободный
  // поиск), поэтому подходящих по аудитории оставляем на клиенте. Пока персоны грузятся — показываем всех.
  const familyPersona = useFamilyPersona();
  // Server already caps the candidate pool (currently 12). Show every persona-matching
  // card in the carousel — do not re-cap to 4 after the audience filter.
  const visibleSimilar = useMemo(() => {
    return data.similar.filter((item) => {
      if (!familyPersona || familyPersona.loading) return true;
      return matchesSelectedPersonaAudience(item, {
        personas: familyPersona.personas,
        selectedPersonaIds: familyPersona.selectedPersonaIds,
      });
    });
  }, [data.similar, familyPersona]);

  // Сервер записал экспозиции по всем кандидатам; после клиентского фильтра и обрезки сообщаем, что
  // реально показано, чтобы аналитика рекомендаций не завышала показы. Ждём загрузки персон.
  const similarRunId = data.similarRunId ?? null;
  const personasReady = !familyPersona || !familyPersona.loading;
  const shownSimilarKey = visibleSimilar.map((item) => item.id).join(",");
  const reportedSimilarRunRef = useRef<string | null>(null);
  useEffect(() => {
    if (!similarRunId || !personasReady) return;
    // Один раз на запуск: если пользователь потом сменит аудиторию в шапке, то уже показанное остаётся показанным.
    if (reportedSimilarRunRef.current === similarRunId) return;
    reportedSimilarRunRef.current = similarRunId;
    void fetch("/api/recommendations/exposures/shown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      keepalive: true,
      body: JSON.stringify({
        runId: similarRunId,
        entityIds: shownSimilarKey ? shownSimilarKey.split(",") : [],
      }),
    }).catch(() => {
      // Телеметрия не должна влиять на страницу.
    });
  }, [similarRunId, personasReady, shownSimilarKey]);
  const hasSimilar = visibleSimilar.length > 0;
  const hasWhyGo = data.whyGo.length > 0;
  const hasGoodFit = data.goodFit.length > 0;

  const marqueeItems = useMemo(() => {
    const items: string[] = [];
    if (sessionLineHero) items.push(sessionLineHero);
    if (data.venue?.name) items.push(data.venue.name);
    if (data.priceLabel) items.push(data.priceLabel);
    if (data.venue?.metro) items.push(data.venue.metro);
    items.push("Билет приходит на e-mail");
    return items;
  }, [sessionLineHero, data.venue, data.priceLabel]);

  return (
    <PublicationPageLayout>
      {data.previewBannerLabel && (
        <div
          role="status"
          className="flex items-center justify-center border-b border-amber-500/35 bg-amber-500/10 px-4 py-3 text-center text-[14px] font-medium text-amber-950"
        >
          {data.previewBannerLabel}
        </div>
      )}

      <PublicationHeroLayout
        heading={<EventHeading data={data} />}
        media={
          <PublicationMediaColumn
            fullPoster
            media={data.media}
            galleryItems={data.galleryItems}
          />
        }
        decision={
          <div ref={ctaRef}>
            <EventDecisionPanel
              data={{ ...data, cta: { ...data.cta, purchaseUrl: selectedPurchaseUrl } }}
              isAuthenticated={isAuthenticated}
              onBooked={handleBookingSuccess}
              initialSessionId={initialBookingSlotId}
              sessionLine={sessionLineHero}
              sessionTargetDate={selectedSession?.startsAt}
              venueShort={venueShort}
              onPlan={handlePlan}
              onBuy={handleBuy}
              onSave={handleSave}
              isPlanned={saveStatus.isIdea || saveStatus.inPlan}
              saveStatusLabel={saveStatusLabel}
              planDate={saveStatus.planDate}
              bookedState={bookedState}
              onBookOther={bookedState && hasOtherBookableSlot ? handleBook : undefined}
            />
          </div>
        }
      />

      {data.importantFacts.length > 0 && (
        <PublicationFactsStrip facts={data.importantFacts} />
      )}

      <EventAboutEditorial
        about={data.about}
        descriptionHtml={data.about.descriptionHtml}
      />

      {publicReviews}

      {Boolean(data.priceNotesHtml) && (
        <PublicationSection className="py-14 md:py-16">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-3 flex items-center gap-3.5">
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]" style={{ fontFamily: "Menlo, monospace" }}>
                  Стоимость
                </span>
                <span className="h-px w-[120px] bg-[rgba(20,18,16,0.10)]" />
              </div>
              <h2
                style={{ fontSize: 30, fontWeight: 400, lineHeight: 1.3, letterSpacing: "-0.02em", color: "#141210" }}
              >
                Сколько это стоит
              </h2>
            </div>
          </div>
          <EventPriceNotes html={data.priceNotesHtml ?? ""} />
        </PublicationSection>
      )}

      <FaqSection items={data.faqItems} className="!border-t-0" />

      {sessions.length > 0 && (
        <PublicationSection className="py-14 md:py-16">
          <div className="mb-6">
            <div className="mb-3 flex items-center gap-3.5">
              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]" style={{ fontFamily: "Menlo, monospace" }}>
                Расписание и сеансы
              </span>
              <span className="h-px flex-1 bg-[rgba(20,18,16,0.10)]" />
              <span className="inline-flex h-7 shrink-0 items-center rounded-full border border-[rgba(20,18,16,0.18)] px-3 text-[13px] text-[#141210]" style={{ fontFamily: "Menlo, monospace" }}>
                {formatSessionCount(sessions.length)}
              </span>
            </div>
            <h2
              style={{ fontSize: 30, fontWeight: 400, lineHeight: 1.3, letterSpacing: "-0.02em", color: "#141210" }}
            >
              Выбери удобное время
            </h2>
          </div>
          <EventSessionSelector
            sessions={sessions}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onPlan={handlePlan}
            onBook={hasSimpleBooking ? handleBook : undefined}
            getBookableSlotId={getBookableSlotId}
            bookLabel={data.cta.simpleBooking?.label}
            isPlanned={saveStatus.inPlan}
            getSessionBooking={getSessionBooking}
            priceLabel={data.priceLabel}
            purchaseUrl={data.cta.purchaseUrl}
            buyLabel={data.cta.buyLabel}
            onBuy={handleBuy}
          />
        </PublicationSection>
      )}

      {data.venue && <EventLocationEditorial venue={data.venue} />}

      {data.organizer && <EventOrganizerLegal organizer={data.organizer} />}

      {hasSimilar && (
        <PublicationSection className="py-14 md:py-16">
          <SimilarEventsSection
            items={visibleSimilar}
            onPlan={handlePlanSimilar}
            allHref={
              data.categorySlug
                ? `/${data.citySlug}/events/category/${data.categorySlug}`
                : `/${data.citySlug}/events`
            }
          />
        </PublicationSection>
      )}

      {!data.hidePublicationStats && (
        <PublicationStatsPanel
          entityId={data.id}
          path={publicActivityPath(data.id, data.citySlug, data.slug)}
        />
      )}

      <EventStickyActionBar
        ctaRef={ctaRef}
        sessionLine={sessionLineSticky}
        priceLabel={data.priceLabel}
        primaryLabel={data.cta.buyLabel}
        primaryHref={selectedPurchaseUrl}
        isPlanned={saveStatus.inPlan}
        isPrimaryLoading={isPrimaryLoading}
        isPlanLoading={isSecondaryLoading}
        onPrimary={handleBuy}
        onBook={hasSimpleBooking ? handleBook : undefined}
        bookLabel={data.cta.simpleBooking?.label}
        bookedState={bookedState}
        onPlan={handlePlan}
        hasPurchaseUrl={hasPurchaseUrl}
      />

      {data.cta.simpleBooking && (
        <EventSimpleBookingModal
          open={bookingModalOpen}
          onOpenChange={(open) => { setBookingModalOpen(open); if (!open) setPlanBookingContext(null); }}
          eventTitle={data.title}
          eventImageUrl={data.media?.posterUrl}
          eventVenue={data.venue?.name}
          eventCategory={data.categoryLabel}
          priceLabel={data.priceLabel}
          booking={data.cta.simpleBooking}
          planItemId={planBookingContext?.planItemId}
          planOccurrence={planBookingContext ?? undefined}
          initialSessionId={initialBookingSlotId}
          isAuthenticated={isAuthenticated}
          onBooked={handleBookingSuccess}
        />
      )}
      <SaveActivityFlowAdaptive
        open={saveModalOpen}
        onOpenChange={setSaveModalOpen}
        isAuthenticated={isAuthenticated}
        collectionTarget={{ activityId: data.id }}
        scenario={saveQuickdateScenario}
        onPersist={handleSaveToPlanConfirm}
        showVisibilityToggle
        isIdea={saveStatus.isIdea}
        inPlan={saveStatus.inPlan}
        planDate={saveStatus.planDate}
        planStartsAt={saveStatus.planStartsAt}
        planItemId={saveStatus.planItemId}
      />

      <Dialog open={planDateChooserOpen} onOpenChange={setPlanDateChooserOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Выберите дату проведения</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {availablePlanDates.map((iso) => (
              <Button
                key={iso}
                type="button"
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  void addToPlanByDate(iso);
                  setPlanDateChooserOpen(false);
                }}
              >
                {formatPlanDateRu(iso)}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </PublicationPageLayout>
  );
}
