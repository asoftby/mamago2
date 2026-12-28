"use client";

import "@/styles/event-page.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRegisterHeaderSaveAction, useSetPublicationIntent } from "@/contexts/PublicationIntentContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { DiscussionsSection } from "@/features/discussions/DiscussionsSection";
import { DISCUSSIONS_ENABLED } from "@/features/discussions/enabled";
import { getAgeYearsFromBirthDate, matchesSelectedPersonaAudience } from "@/lib/discovery/audienceEligibility";
import { formatCompactPrice } from "@/components/shared/PublicationPriceDisplay";
import { childNameDative } from "@/lib/family/fitBadgeLabel";
import { pluralRu } from "@/lib/event/pluralRu";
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
import { formatHHMM } from "@/lib/formatters/date";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { shouldFetchOwnSaveStatus, shouldRefetchAfterFlowClose } from "@/features/save/saveStatusFetchGuard";
import { EventBlock } from "./EventBlock";
import { EventPriceCard, EventTopBar, EventVenueBlock } from "./EventPageBlocks";
import { EventRichDescription } from "./EventRichDescription";
import { resolveSessionPurchaseUrl } from "@/lib/event/resolveSessionPurchaseUrl";
import { EventDecisionPanel, EventHeading, formatSessionShort } from "./EventDecisionPanel";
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
import { SimilarEventsList } from "./SimilarEventsList";
import { FaqSection } from "@/components/public/FaqSection";
import { PublicationMediaColumn } from "@/components/media/PublicationMediaColumn";
import { PublicationStatsPanel } from "@/components/publication-stats";
import { postAnalyticsEvent } from "@/lib/analytics/client";
import { PublicationPageLayout } from "@/components/publication-page/PublicationPageLayout";
import { PublicationHeroLayout } from "@/components/publication-page/PublicationHeroLayout";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { getEventSaveStatusLabel } from "@/lib/event/eventSaveStatusLabel";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { planAddUndo, readPlanRestore, toastRemovedFromPlan } from "@/lib/my-plan/planUndo";
import { addLinkedEventToPlan } from "@/lib/my-plan/addLinkedEventToPlan";
import { useUpcomingSessions } from "./useUpcomingSessions";

/* ── Helpers ──────────────────────────────────────────────── */

/** «Соне 6 лет — как раз по возрасту», from the family's children and the event's real age range. */
function familyFitLine(
  range: EventPageData["childAgeRange"],
  personas: Array<{ kind: string; displayName: string; birthDate?: string | null }>,
): string | undefined {
  if (!range) return undefined;
  const fits = personas.flatMap((persona) => {
    const age = persona.kind === "child" ? getAgeYearsFromBirthDate(persona.birthDate ?? undefined) : null;
    if (age === null || age < range.from || age > range.to) return [];
    const dative = childNameDative(persona.displayName);
    const years = `${age} ${pluralRu(age, ["год", "года", "лет"])}`;
    return [dative ? `${dative} ${years}` : `${persona.displayName}: ${years}`];
  });
  return fits.length ? `${fits.join(" и ")} — как раз по возрасту.` : undefined;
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
  // A session with closed sales cannot be chosen, so it is never the default.
  const [selectedId, setSelectedId] = useState<string | null>(
    () => (data.sessions.find((s) => !s.purchaseClosed) ?? data.sessions[0])?.id ?? null,
  );

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && sessions.some((s) => s.id === prev)) return prev;
      return (sessions.find((s) => !s.purchaseClosed) ?? sessions[0])?.id ?? null;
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
    ? formatSessionShort(selectedSession.startsAt)
    : sessions.length === 0
      ? "Расписание уточняется"
      : undefined;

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
          const saved = await res.json() as { planItem?: { id?: string; created?: boolean } };
          const savedSession = sessions.find(session => session.id === result.timeSlotId && getLocalDateKey(new Date(session.startsAt)) === result.dateISO);
          toastAddedToPlan(result.dateISO, {
            time: result.time,
            name: data.title,
            book: prebookAction(saved.planItem?.id, result.dateISO, savedSession?.startsAt),
            undo: planAddUndo({
              response: saved,
              target: { activityId: data.id, title: data.title, coverImageUrl: data.media.posterUrl },
              previous: saveStatus.inPlan ? { date: saveStatus.planDate, startsAt: saveStatus.planStartsAt } : null,
              date: result.dateISO,
              onDone: loadSaveStatus,
            }),
          });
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
          toastRemovedFromPlan(await readPlanRestore(res), loadSaveStatus);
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
    [data.id, data.media.posterUrl, data.title, formatPlanDateRu, loadSaveStatus, prebookAction, sessions, saveStatus],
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
        toastAddedToPlan(dateISO, { name: data.title, book: prebookAction(saved.planItem?.id, dateISO) });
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
  const price = formatCompactPrice(data.priceLabel);
  const perTicket = data.cta.buyLabel === "Купить билет" && /\d/.test(price);
  const personas = familyPersona?.personas ?? [];
  // A family total only for family events priced per ticket from one numeric price.
  const tickets = isAuthenticated && personas.length > 1 ? personas.length : 2;
  const priceSummary = perTicket && data.priceFromAmount && data.childAgeRange
    ? {
        label: tickets > 2 || (isAuthenticated && personas.length > 1)
          ? `Вся семья, ${tickets} ${pluralRu(tickets, ["билет", "билета", "билетов"])}`
          : "Взрослый и ребёнок",
        price: formatCompactPrice(data.priceLabel.replace(/\d[\d\s\u00a0]*(?:[.,]\d+)?/, String(data.priceFromAmount * tickets))),
      }
    : undefined;
  const hasKnownPrice = /\d/.test(price) || /бесплатно/i.test(price);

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

      <EventTopBar
        backHref={`/${data.citySlug}/events`}
        title={data.title}
        isSaved={saveStatus.isIdea || saveStatus.inPlan}
        savedLabel={saveStatusLabel}
        onSave={handlePlan}
      />

      <div className="h-3 lg:hidden" />
      <PublicationHeroLayout
        heading={<EventHeading data={data} />}
        media={
          <PublicationMediaColumn
            fullPoster
            layout="tiles"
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
              sessions={sessions}
              selectedId={selectedSession?.id ?? null}
              onSelect={setSelectedId}
              getSessionBooking={getSessionBooking}
              fitLine={familyFitLine(data.childAgeRange, personas)}
              sessionLine={sessionLineHero}
              sessionTargetDate={selectedSession?.startsAt}
              onBuy={handleBuy}
              bookedState={bookedState}
              onBookOther={bookedState && hasOtherBookableSlot ? handleBook : undefined}
            />
          </div>
        }
        details={
          <>
            {(data.about.descriptionHtml || data.about.summary) && (
              <EventBlock title="Что будет">
                <EventRichDescription
                  htmlContent={data.about.descriptionHtml ?? ""}
                  plainTextSummary={data.about.summary}
                  collapsedHeight={264}
                  appearance="plain"
                />
              </EventBlock>
            )}

            {data.venue && <EventVenueBlock venue={data.venue} />}

            {(data.priceNotesHtml || hasKnownPrice) && (
              <EventPriceCard price={price} perTicket={perTicket} notesHtml={data.priceNotesHtml} summary={priceSummary} />
            )}

            {publicReviews}

            {DISCUSSIONS_ENABLED ? (
              <DiscussionsSection
                embedded
                guest={!isAuthenticated}
                place={{ name: data.title, caption: data.venue?.name ?? data.categoryLabel ?? null, rating: null }}
              />
            ) : null}

            <FaqSection items={data.faqItems} className="!border-t-0" />

            <SimilarEventsList
              items={visibleSimilar}
              allHref={
                data.categorySlug
                  ? `/${data.citySlug}/events/category/${data.categorySlug}`
                  : `/${data.citySlug}/events`
              }
            />

            {data.organizer && (
              <p className="mt-9 text-[13px] text-[#5C544B]">
                Организатор: {data.organizer.name}
                {data.organizer.unp ? `, УНП ${data.organizer.unp}` : ""}
              </p>
            )}
          </>
        }
      />

      {!data.hidePublicationStats && (
        <PublicationStatsPanel
          entityId={data.id}
          path={publicActivityPath(data.id, data.citySlug, data.slug)}
        />
      )}

      <EventStickyActionBar
        ctaRef={ctaRef}
        sessionLine={sessionLineHero}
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
        hideDesktopBar
      />

      {data.cta.simpleBooking && (
        <EventSimpleBookingModal
          open={bookingModalOpen}
          onOpenChange={(open) => { setBookingModalOpen(open); if (!open) setPlanBookingContext(null); }}
          eventTitle={data.title}
          eventImageUrl={data.media?.posterUrl}
          eventVenue={data.venue?.name}
          eventAddress={data.venue?.address}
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
