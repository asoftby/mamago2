"use client";

import { toast } from "@/lib/toast";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBirthdayBuilderWithGate } from "../hooks/useBirthdayBuilderWithGate";
import { useBirthdayAgeSignals } from "../hooks/useBirthdayAgeSignals";
import { BirthdayAgeSignalHydration } from "./BirthdayAgeSignalHydration";
import { BirthdayBuilderAuthProvider } from "../context/BirthdayBuilderAuthContext";
import { PostLoginChildChoiceModal } from "./PostLoginChildChoiceModal";
import { getDisplayedAgeLabel } from "../lib/ageSignalMapper";
import { StepStart } from "./steps/StepStart";
import { StepWhen } from "./steps/StepWhen";
import { StepWho } from "./steps/StepWho";
import { StepFormat } from "./steps/StepFormat";
import { StepPick } from "./steps/StepPick";
import { StepReview } from "./steps/StepReview";
import { useRealBirthdayCatalog } from "../hooks/useRealBirthdayCatalog";
import { matchesBirthdayRequirements } from "../lib/realCatalog";
import {
  catalogPriceSummary, compatibleCatalogSelection, eligibleAddons, hasValidCatalogAnchor,
  isLocationCompatible, placeTypeForBase, selectedCatalogOffers,
} from "../lib/catalogSelection";
import { ageMonthsOnDate, calendarDateKeyToIso, calendarKeyIsPast } from "../lib/partyDate";
import { interestSlugsForTheme } from "../lib/themeInterestMatch";
import { budgetMaxByn } from "../lib/budgetRanges";
import { BuilderProgressDots } from "./BuilderProgressDots";
import { BuilderSummaryBar } from "./BuilderSummaryBar";
import { BuilderContextPanel } from "./BuilderContextPanel";
import type { BuilderStep, PlaceType } from "../types/builder";
import { partyRequest } from "../lib/partySubmitFlow";
import {
  builderStateFromDraft, draftFromSavedOffers, partyReviewScope, partyReviewStorageKey, type RestorableDraft,
} from "../lib/partyDraftRestore";
import type { PartyFlowState } from "../lib/partySubmitFlow";

const NEXT_LABELS: Partial<Record<BuilderStep, string>> = {
  when: "Далее — для кого",
  who: "Далее — формат",
  format: "Подобрать",
  pick: "Дальше",
};

const GUESTS_RANGE: Record<string, { min: number; max: number | null }> = {
  up5: { min: 1, max: 5 }, "5-10": { min: 6, max: 10 },
  "10-15": { min: 11, max: 15 }, "15plus": { min: 16, max: null },
};

function canProceedFromStep(
  step: BuilderStep,
  state: ReturnType<typeof useBirthdayBuilderWithGate>["state"]
): boolean {
  switch (step) {
    case "when":
      return Boolean(state.quiz.dateRangeFrom) && !calendarKeyIsPast(state.quiz.dateRangeFrom) && !calendarKeyIsPast(state.quiz.dateRangeTo);
    case "who":
      return Boolean(state.quiz.guestsGroup);
    case "format":
      return Boolean(state.quiz.placeType || state.quiz.anyPlace) && Boolean(state.quiz.budgetGroup);
    case "pick":
      return false; // Checked against the verified published catalog below.
    default:
      return true;
  }
}

/** Пакет на площадке оформляется как PACKAGE: только так сервер принимает дополнения и замены в нём. */
function venueModeOf(placeType: PlaceType | null, base?: { productType: string } | null): "VENUE" | "PACKAGE" | "HOME" | "OUTDOOR" {
  if (placeType === "HOME" || placeType === "OUTDOOR" || placeType === "PACKAGE") return placeType;
  return base?.productType === "PARTY_PACKAGE" ? "PACKAGE" : "VENUE";
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

interface Props {
  citySlug: string;
}

function BirthdayBuilderShellInner({ citySlug }: Props) {
  const router = useRouter();
  const builder = useBirthdayBuilderWithGate(citySlug);
  const { clearSessionDraft } = builder;
  const ageSignals = useBirthdayAgeSignals();
  // Keep the draft ID and idempotency key alive across review-step unmount/remount.
  const submissionFlowRef = useRef<PartyFlowState>({
    draft: null, pending: null, key: null, submitted: false,
  });
  const [submissionBusy, setSubmissionBusy] = useState(false);
  const [submissionSent, setSubmissionSent] = useState(false);
  const [compositionSaved, setCompositionSaved] = useState(false);
  const markSubmissionSent = useCallback(() => {
    clearSessionDraft();
    setSubmissionSent(true);
  }, [clearSessionDraft]);
  const closeFallbackHref = `/${citySlug}/birthday`;

  const handleClose = () => {
    if (submissionBusy) return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(closeFallbackHref);
  };
  const { state, nextStep, prevStep } = builder;
  const currentStep = state.ui.currentStep as BuilderStep;

  const postLoginCurrentAgeLabel = getDisplayedAgeLabel({
    ageGroup: state.quiz.ageGroup,
    selectedAgeLabel: state.quiz.selectedAgeLabel,
  });

  const catalog = useRealBirthdayCatalog(citySlug);
  // Soft budget: compared with the whole party in review, never used to hide single offers.
  const maxBudget = budgetMaxByn(state.quiz.budgetGroup);

  const ageMonths = useMemo(() => {
    const person = state.quiz.partyForChild;
    if (person?.recipientType === "adult") return null;
    if (person?.recipientType === "guest" && person.statedAgeYears != null) {
      return person.statedAgeYears >= 18 ? null : person.statedAgeYears * 12;
    }
    return ageMonthsOnDate(person?.birthDateIso, calendarDateKeyToIso(state.quiz.dateRangeFrom));
  }, [state.quiz.partyForChild, state.quiz.dateRangeFrom]);

  const guests = GUESTS_RANGE[state.quiz.guestsGroup ?? ""] ?? null;

  const visibleOffers = useMemo(() => catalog.offers.filter((offer) =>
    isLocationCompatible(offer, state.quiz.placeType) &&
    matchesBirthdayRequirements(offer, {
      ageMonths, childrenMin: guests?.min, childrenMax: guests?.max,
    })),
    [catalog.offers, state.quiz.placeType, ageMonths, guests?.min, guests?.max]);

  const { timeStart, timeEnd } = state.partyPlanning;
  const slotDate = calendarDateKeyToIso(state.quiz.dateRangeFrom);
  const validBase = hasValidCatalogAnchor(
    visibleOffers, state.selection.selectedBaseId, state.quiz.placeType,
  );
  const [categoryRequests, setCategoryRequests] = useState<Array<import("../lib/realCatalog").PartyCategoryKey>>([]);
  const selectedOffers = useMemo(() => {
    if (!validBase) return [];
    const allowedAddonIds = new Set(eligibleAddons(
      visibleOffers, state.selection.selectedBaseId, state.quiz.placeType,
    ).map((offer) => offer.id));
    return selectedCatalogOffers(
      visibleOffers, state.selection.selectedBaseId,
      state.selection.selectedAddonIds.filter((id) => allowedAddonIds.has(id)),
    );
  }, [visibleOffers, state.selection.selectedBaseId, state.selection.selectedAddonIds, state.quiz.placeType, validBase]);

  // «Заказать праздник» on an offer page: preselect it as the base after the saved draft is restored.
  const { requestedBaseId, clearRequestedBase, draftHydrated, preselectBase } = builder;
  useEffect(() => {
    if (!requestedBaseId || !draftHydrated || catalog.status !== "ready") return;
    const offer = catalog.offers.find((item) => item.id === requestedBaseId);
    const placeType = offer ? placeTypeForBase(offer) : null;
    if (offer && placeType) preselectBase(offer.id, placeType);
    clearRequestedBase();
  }, [requestedBaseId, draftHydrated, catalog.status, catalog.offers, preselectBase, clearRequestedBase]);

  // «Продолжить» on a saved draft: reopen it on the review step; the step restores the server draft.
  const { requestedDraftId, clearRequestedDraft, replaceState, submissionOwnerId, isAuthenticated,
    isAuthLoading, requestLoginToSubmit } = builder;
  // The review step must not restore anything until the requested draft is the current one.
  const openingDraft = Boolean(requestedDraftId) && (isAuthLoading || isAuthenticated);
  const draftRequestRef = useRef<string | null>(null);
  const draftLoginRef = useRef<string | null>(null);
  useEffect(() => {
    if (!requestedDraftId || isAuthLoading || draftRequestRef.current === requestedDraftId) return;
    if (!isAuthenticated) {
      if (draftLoginRef.current !== requestedDraftId) requestLoginToSubmit();
      draftLoginRef.current = requestedDraftId;
      return;
    }
    if (!draftHydrated || !submissionOwnerId || catalog.status === "loading") return;
    draftRequestRef.current = requestedDraftId;
    const ownerId = submissionOwnerId;
    void (async () => {
      try {
        const draft = await partyRequest<RestorableDraft>("/api/parent/parties/" + encodeURIComponent(requestedDraftId), "GET");
        const source = draftFromSavedOffers(draft, (offerId) => {
          const offer = catalog.offers.find((item) => item.id === offerId);
          return offer ? placeTypeForBase(offer) : null;
        });
        const next = draft.citySlug === citySlug ? builderStateFromDraft(state, source) : null;
        if (!next || !next.selection.selectedBaseId || !next.quiz.placeType) {
          toast.error("Этот черновик нельзя продолжить в конструкторе");
          router.replace("/me/birthdays");
          return;
        }
        try {
          localStorage.setItem(partyReviewStorageKey(partyReviewScope(ownerId, citySlug,
            venueModeOf(next.quiz.placeType, catalog.offers.find((offer) => offer.id === next.selection.selectedBaseId)), next.selection.selectedBaseId)), draft.id);
        } catch { /* Storage is optional; the parent can save the composition again. */ }
        // Another draft may share city, format and base: drop the one held in memory.
        submissionFlowRef.current = { draft: null, pending: null, key: null, submitted: false };
        replaceState(next);
      } catch {
        router.replace("/me/birthdays");
        return;
      }
      clearRequestedDraft();
    })();
  }, [requestedDraftId, isAuthLoading, isAuthenticated, requestLoginToSubmit, draftHydrated, submissionOwnerId,
    citySlug, state, replaceState, router, clearRequestedDraft, catalog.offers, catalog.status]);

  // Persisted selections must be pruned when a party format or base changes.
  const { pruneCatalogSelection } = builder;
  useEffect(() => {
    if (catalog.status !== "ready" || currentStep === "done") return;
    const compatible = compatibleCatalogSelection(
      visibleOffers, state.selection.selectedBaseId, state.quiz.placeType, state.selection.selectedAddonIds,
    );
    if (compatible.selectedBaseId !== state.selection.selectedBaseId ||
        compatible.selectedAddonIds.length !== state.selection.selectedAddonIds.length) {
      pruneCatalogSelection(visibleOffers, state.quiz.placeType);
    }
  }, [catalog.status, currentStep, visibleOffers, state.selection.selectedBaseId,
    state.selection.selectedAddonIds, state.quiz.placeType, pruneCatalogSelection]);

  // Стартовый экран только для нетронутого конструктора: черновик и переход с предложения идут сразу в шаги.
  const [started, setStarted] = useState(false);
  const atStart = !started && currentStep === "when" && !requestedBaseId && !requestedDraftId &&
    !state.selection.selectedBaseId && !state.quiz.dateRangeFrom;
  const readyPackages = useMemo(() => catalog.offers.filter((offer) =>
    offer.productType === "PARTY_PACKAGE" && placeTypeForBase(offer)), [catalog.offers]);

  const chosenBase = catalog.offers.find((offer) => offer.id === state.selection.selectedBaseId) ?? null;
  const prices = catalogPriceSummary(selectedOffers);
  const totalPrice = prices.minimumByn;
  const reviewLocked = compositionSaved && validBase;
  const overBudget = maxBudget != null && totalPrice > maxBudget;
  const canNext = currentStep === "pick"
    ? catalog.status === "ready" && validBase
    : currentStep !== "done" && canProceedFromStep(currentStep, state);
  const nextLabel = NEXT_LABELS[currentStep] ?? "Далее";

  return (
    <>
      <BirthdayAgeSignalHydration builder={builder} signals={ageSignals} />
      <PostLoginChildChoiceModal
        open={builder.postLoginChildModalOpen}
        onOpenChange={builder.handlePostLoginModalOpenChange}
        childrenList={builder.postLoginChildrenList}
        currentAgeLabel={postLoginCurrentAgeLabel}
        onChooseChild={(child) => builder.resolvePostLoginChildChoice(child)}
        onKeepManual={() => builder.resolvePostLoginChildChoice("manual")}
      />

      {/* Правая панель «Ваш выбор» на широком экране */}
      <style>{`
        .pb-two-col{display:block}
        .pb-context-panel{display:none}
        @media (min-width:1024px){
          .pb-two-col{display:grid;grid-template-columns:minmax(0,640px) 320px;gap:56px;align-items:start}
          .pb-context-panel{display:block;position:sticky;top:96px;border-radius:24px;background:#F6F1E9;padding:20px}
        }
        .pb-context-title{font-size:19px;font-weight:600;color:#141210;margin:0 0 12px}
        .pb-context-empty{font-size:14px;color:#5C544B;margin:0}
        .pb-context-list{margin:0;display:flex;flex-direction:column;gap:12px}
        .pb-context-list dt{font-size:13px;color:#6F675F}
        .pb-context-list dd{margin:2px 0 0;font-size:15px;color:#141210;font-weight:500}
      `}</style>

      <div
        style={{
          minHeight: "100vh",
          background: "#fff",
          color: "#141210",
          WebkitFontSmoothing: "antialiased",
          paddingBottom: 150, // room for the two-row summary bar on phones
        }}
      >
        {/* Top bar */}
        <div
          style={{
            borderBottom: "1px solid rgba(20,18,16,.10)",
            background: "rgba(255,255,255,.6)",
            position: "sticky",
            top: 0,
            zIndex: 50,
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
          }}
        >
          <div
            style={{
              maxWidth: 1180,
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 16px",
            }}
          >
            <button
              type="button"
              onClick={handleClose}
              disabled={submissionBusy}
              aria-label="Закрыть"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]"
            >
              <CloseIcon />
            </button>
            {!atStart && <BuilderProgressDots currentStep={currentStep} />}
          </div>
        </div>

        {/* Step content */}
        <main
          style={{
            maxWidth: 1180,
            margin: "0 auto",
            padding: "24px 20px 48px",
          }}
        >
          {chosenBase && (currentStep === "when" || currentStep === "who" || currentStep === "format") && (
            <p role="status" className="mb-6 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-stone-800">
              Вы выбрали «{chosenBase.title}». Уточните дату, гостей и формат, и перейдём к оформлению заявки.
            </p>
          )}
          {atStart && (
            <StepStart
              accountId={builder.submissionOwnerId}
              packages={readyPackages}
              onStart={(child) => { if (child) builder.setPartyForChild(child); setStarted(true); }}
              onPickPackage={(offer, child) => {
                const placeType = placeTypeForBase(offer);
                if (!placeType) return;
                if (child) builder.setPartyForChild(child);
                preselectBase(offer.id, placeType);
                setStarted(true);
              }}
            />
          )}
          {!atStart && (currentStep === "when" || currentStep === "who" || currentStep === "format") && (
            <div className="pb-two-col">
              <div>
                {currentStep === "when" && <StepWhen builder={builder} />}
                {currentStep === "who" && <StepWho builder={builder} ageSignals={ageSignals} />}
                {currentStep === "format" && <StepFormat builder={builder} />}
              </div>
              <BuilderContextPanel state={state} baseTitle={chosenBase?.title ?? null} />
            </div>
          )}
          {currentStep === "pick" && (
            <StepPick
              citySlug={citySlug}
              offers={visibleOffers}
              allOfferCount={catalog.offers.length}
              loading={catalog.status === "loading"}
              error={catalog.error}
              onRetry={catalog.retry}
              placeType={state.quiz.placeType}
              themeSlugs={interestSlugsForTheme(state.quiz.theme)}
              slot={slotDate && timeStart && timeEnd && timeStart < timeEnd
                ? { date: slotDate, timeFrom: timeStart, timeTo: timeEnd, childrenCount: guests?.max ?? guests?.min ?? 1 } : null}
              selectedBaseId={state.selection.selectedBaseId}
              selectedAddonIds={state.selection.selectedAddonIds}
              onSelectBase={(id) => {
                const offer = catalog.offers.find((item) => item.id === id);
                const derived = !state.quiz.placeType && offer ? placeTypeForBase(offer) : null;
                if (derived) { preselectBase(id, derived); return; }
                // «Неважно» и замена основы: снова показываем все форматы.
                if (state.quiz.anyPlace && id === state.selection.selectedBaseId) builder.setBasics({ anyPlace: true });
                builder.selectBase(id);
              }}
              onToggleAddon={(id) => {
                const offer = visibleOffers.find(item => item.id === id);
                if (offer?.category && !state.selection.selectedAddonIds.includes(id)) {
                  setCategoryRequests(current => current.filter(category => category !== offer.category));
                }
                builder.toggleAddon(id);
              }}
              packageAddons={state.selection.packageAddons}
              onPackageAddons={builder.setPackageAddons}
              selectedCategoryKeys={categoryRequests}
              onToggleCategory={(category) => setCategoryRequests(current => current.includes(category)
                ? current.filter(value => value !== category) : [...current, category])}
            />
          )}
          {currentStep === "done" && openingDraft && <p role="status" className="py-10 text-center">Открываем черновик…</p>}
          {currentStep === "done" && !openingDraft && <StepReview
            key={JSON.stringify([builder.submissionOwnerId, state.selection.selectedBaseId, state.selection.selectedAddonIds])}
            offers={selectedOffers}
            selectedBaseId={state.selection.selectedBaseId}
            onCompositionSaved={setCompositionSaved}
            replacementCatalog={visibleOffers}
            candidates={eligibleAddons(visibleOffers, state.selection.selectedBaseId, state.quiz.placeType)}
            ownerId={builder.submissionOwnerId}
            restoredRecipient={builder.restoredRecipient}
            addonCategories={categoryRequests.filter(category => !selectedOffers.slice(1).some(offer => offer.category === category))}
            citySlug={citySlug}
            dateIso={state.partyPlanning.dateIso}
            quizDateKey={state.quiz.dateRangeFrom}
            maxBudget={maxBudget}
            childBirthDateIso={state.quiz.partyForChild?.birthDateIso ?? null}
            statedAgeYears={state.quiz.partyForChild?.statedAgeYears ?? null}
            guestsGroup={state.quiz.guestsGroup}
            timeStart={state.partyPlanning.timeStart}
            timeEnd={state.partyPlanning.timeEnd}
            venueMode={venueModeOf(state.quiz.placeType, chosenBase)}
            packageAddons={state.selection.packageAddons}
            onPackageAddons={builder.setPackageAddons}
            childName={state.quiz.partyForChild?.name ?? null}
            authenticated={builder.isAuthenticated}
            authLoading={builder.isAuthLoading}
            requestLogin={builder.requestLoginToSubmit}
            flowStateRef={submissionFlowRef}
            busy={submissionBusy}
            onBusyChange={setSubmissionBusy}
            sent={submissionSent}
            onSent={markSubmissionSent}
          />}
        </main>

        {/* Summary sticky bar */}
        {!atStart && <BuilderSummaryBar
          state={state}
          totalPrice={currentStep === "done" ? 0 : totalPrice}
          priceIsFrom={prices.hasFromPrices}
          unknownCount={prices.unknownCount}
          overBudget={overBudget}
          currentStep={currentStep}
          onBack={() => { if (!submissionBusy && !submissionSent && !reviewLocked) prevStep(); }}
          backDisabled={submissionBusy || submissionSent || reviewLocked}
          onNext={nextStep}
          canNext={canNext && !submissionBusy}
          nextLabel={nextLabel}
          showDone={currentStep === "done"}
        />}
      </div>
    </>
  );
}

export function BirthdayBuilderShell({ citySlug }: Props) {
  return (
    <BirthdayBuilderAuthProvider>
      <BirthdayBuilderShellInner citySlug={citySlug} />
    </BirthdayBuilderAuthProvider>
  );
}
