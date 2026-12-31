"use client";

import { PhoneInputByMask } from "@/components/phone/PhoneInputByMask";
import { StepHeading, stepChipClass } from "../StepHeading";
import { RsStepper } from "@/components/request/requestSheetKit";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { SETTINGS_INPUT, SETTINGS_LABEL } from "@/components/settings/settingsUi";
import { PRIMARY } from "@/components/activity/sheetUi";
import { loadProfileChildren } from "../../lib/profileChildrenRequest";
import type { ProfileChildPayload } from "../../lib/profileChildSelection";
import { money } from "../../lib/money";
import type { BuilderSelection } from "../../types/builder";
import { forgetGuestReviewForm, readGuestReviewForm, saveGuestReviewForm } from "../../lib/guestReviewForm";
import { partyReviewScope, partyReviewStorageKey } from "../../lib/partyDraftRestore";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import type { BirthdayCatalogItem, PartyCategoryKey } from "../../lib/realCatalog";
import { catalogPriceLabel, catalogPriceSummary, partyBudgetWarning } from "../../lib/catalogSelection";
import { PartyRequestError, partyRequest, clearBirthdayPackageAddons, saveBirthdayComposition, submitBirthdayParty, submittedPartyId, type PartyFlowState, type PartyReviewDraft } from "../../lib/partySubmitFlow";
import { calendarDateKeyToIso, childAgeYearsOnDate, partyDurationMinutes } from "../../lib/partyDate";
import { partyPriceView } from "../../lib/partyPriceView";
import { PackageCompositionPanel } from "../PackageCompositionPanel";
import { PackageAddonList } from "../PackageAddonList";
import { PartyOfferCard } from "../PartyOfferCard";
import { CATEGORY_LABELS } from "../OfferSheet";
import { packageAddonReviewState, type AddonSelection } from "../../lib/packageAddons";
import { minimumPackageMinutes } from "@/lib/birthday/packageAddonSnapshot";
import { GUESTS_GROUP_LABELS, childrenCountFromGuestsGroup } from "../../lib/partyReviewPrefill";
import type { BirthdayGuestsGroup } from "../../../types/birthday";

type Props = {
  offers: BirthdayCatalogItem[];
  candidates: BirthdayCatalogItem[];
  replacementCatalog?: BirthdayCatalogItem[];
  selectedBaseId: string | null;
  onCompositionSaved: (saved: boolean) => void;
  ownerId: string | null;
  restoredRecipient?: { name: boolean; age: boolean } | null;
  addonCategories?: PartyCategoryKey[];
  citySlug: string;
  dateIso: string | null;
  quizDateKey: string | null;
  /** Upper bound of the chosen budget group in BYN; informational only. */
  maxBudget: number | null;
  timeStart: string | null;
  timeEnd: string | null;
  venueMode: "VENUE" | "PACKAGE" | "HOME" | "OUTDOOR";
  childName: string | null;
  childBirthDateIso: string | null;
  statedAgeYears?: number | null;
  /** Children range from step 2; prefills the exact count instead of asking again. */
  guestsGroup?: BirthdayGuestsGroup | null;
  authenticated: boolean;
  authLoading: boolean;
  requestLogin: () => void;
  flowStateRef: RefObject<PartyFlowState>;
  busy: boolean;
  packageAddons?: BuilderSelection["packageAddons"];
  onPackageAddons?: (value: BuilderSelection["packageAddons"]) => void;
  onBusyChange: (value: boolean) => void;
  sent: boolean;
  onSent: () => void;
};

const FIELD = "grid min-w-0 content-start gap-1.5 " + SETTINGS_LABEL;
const INPUT = SETTINGS_INPUT + " block min-w-0 font-normal";
// Поля внутри персиковой карточки заявки белые.
const FORM_INPUT = INPUT.replace("bg-[#F6F1E9]", "bg-white");
const HINT = "text-[13px] font-normal text-[#6F675F]";
const COUNTER = "flex min-h-12 items-center justify-between gap-3 " + SETTINGS_LABEL;
const SOFT = "h-11 max-w-full rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210] shadow-none hover:bg-[#ECE6DD]";

function forgetReviewDraft(scope: string | null) {
  if (!scope) return;
  try { localStorage.removeItem(partyReviewStorageKey(scope)); } catch { /* Storage is optional. */ }
}

export function StepReview({
  offers: initialOffers, candidates, replacementCatalog = candidates, ownerId, restoredRecipient, selectedBaseId, onCompositionSaved, addonCategories: initialCategories = [], citySlug, dateIso, quizDateKey, maxBudget, timeStart, timeEnd, venueMode, childName, childBirthDateIso, statedAgeYears, guestsGroup = null,
  authenticated, authLoading, requestLogin, flowStateRef, busy, onBusyChange, sent, onSent,
  packageAddons = null, onPackageAddons = () => {},
}: Props) {
  const anchor = initialOffers[0];
  const scope = ownerId && selectedBaseId ? partyReviewScope(ownerId, citySlug, venueMode, selectedBaseId) : null;
  const [review, setReview] = useState<PartyReviewDraft | null>(null);
  const [restoreState, setRestoreState] = useState<"loading" | "ready" | "error">("loading");
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [packageReplacement, setPackageReplacement] = useState<string | null>(null);
  const [packageOfferId, setPackageOfferId] = useState("");
  const [replacementId, setReplacementId] = useState<string | null>(null);
  const [candidateId, setCandidateId] = useState("");
  const [updatedAge, setUpdatedAge] = useState("");
  const [updatedName, setUpdatedName] = useState("");
  const packageItems = review?.items.filter(item => item.role === "INCLUDED") ?? [];
  const hasPackageChanges = packageItems.some(item => item.packageComponentChange);
  const unsupportedPackageChanges = hasPackageChanges && venueMode !== "PACKAGE";
  const { snapshot: packageAddonSnapshot, show: showPackageAddons, addons: publishedPackageAddons,
    hasSaved: hasSavedPackageAddons, stale: stalePackageAddons } =
    packageAddonReviewState(review?.packageAddonSnapshot, anchor, venueMode);
  const packageAddonSelections = packageAddonSnapshot?.lines.map(line => ({
    addonId: line.addonId, quantity: line.quantity,
  })) ?? [];
  const hasPackageAddons = packageAddonSelections.length > 0;
  const minPackageMinutes = packageAddonSnapshot ? minimumPackageMinutes(packageAddonSnapshot) : 0;
  const originalPackagePrice = review?.items.find(item => item.role === "ANCHOR")?.offerPriceSnapshot;
  const pendingReplacementIds = new Set(packageItems.flatMap(item => {
    const change = item.packageComponentChange;
    return change?.requiresQuote && change.replacementOfferId ? [change.replacementOfferId] : [];
  }));
  const replacementTarget = packageItems.find(item => item.id === packageReplacement);
  const packageChoices = replacementTarget ? replacementCatalog.filter(offer =>
    offer.category === replacementTarget.category && offer.productType === "PARTY_SERVICE" &&
    offer.category !== "VENUE" && offer.businessId !== anchor?.businessId &&
    !review?.items.some(item => item.offerId === offer.id)) : [];
  const savedIds = review?.items.filter(item => item.role === "STANDALONE").map(item => item.offerId);
  const offers = anchor && savedIds ? [anchor, ...savedIds.flatMap(id => {
    const offer = candidates.find(candidate => candidate.id === id) ?? replacementCatalog.find(candidate => candidate.id === id) ?? initialOffers.find(candidate => candidate.id === id);
    return offer ? [offer] : [];
  })] : initialOffers;
  const hasUnavailableSelection = Boolean(savedIds && anchor && savedIds.length !== offers.length - 1);
  const addonCategories = review ? review.items.filter(item => item.role === "ADDON")
    .map(item => item.category as PartyCategoryKey) : initialCategories;
  const estimate = review?.estimate;
  const hasExactPrice = estimate?.lines.some(line => line.mode === "EXACT") || Boolean(packageAddonSnapshot && Number(packageAddonSnapshot.knownPriceByn) > 0);
  const hasFromPrice = estimate?.lines.some(line => line.mode === "FROM");
  const priceByOffer = new Map(estimate?.lines.map(line => [line.offerId, line]));
  function priceLabel(offer: BirthdayCatalogItem) {
    const line = priceByOffer.get(offer.id);
    return line
      ? catalogPriceLabel({ priceFrom: line.amount, priceMode: line.mode, currency: "BYN" })
      : catalogPriceLabel(offer);
  }
  const total = estimate
    ? { minimumByn: estimate.minimumByn, hasUnknownPrices: estimate.unknownCount > 0,
      unknownCount: estimate.unknownCount, hasFromPrices: Boolean(hasFromPrice) }
    : catalogPriceSummary(offers);
  const priceView = partyPriceView(estimate
    ? { minimumByn: estimate.minimumByn, hasFromPrices: Boolean(hasFromPrice), unknownCount: estimate.unknownCount }
    // Before a draft exists only catalogue prices are known; a starting price keeps the total preliminary.
    : { minimumByn: total.minimumByn, hasFromPrices: total.hasFromPrices, unknownCount: total.unknownCount });
  const budgetWarning = partyBudgetWarning(total, maxBudget, priceView.kind === "EXACT");
  const anchorLine = anchor ? priceByOffer.get(anchor.id) : undefined;
  // A zero after changes never reads as a firm "0 BYN".
  const packageCurrentPriceLabel = !hasPackageChanges || !anchorLine ? null
    : anchorLine.amount === 0 ? (anchorLine.mode === "EXACT" ? "Бесплатно" : "цена уточняется")
      : catalogPriceLabel({ priceFrom: anchorLine.amount, priceMode: anchorLine.mode, currency: "BYN" });
  const [guestForm] = useState(() => readGuestReviewForm(citySlug));
  const [date, setDate] = useState(guestForm?.date || (dateIso ?? calendarDateKeyToIso(quizDateKey) ?? ""));
  const [timeFrom, setTimeFrom] = useState(guestForm?.timeFrom ?? timeStart ?? "15:00");
  const [timeTo, setTimeTo] = useState(guestForm?.timeTo ?? timeEnd ?? "18:00");
  const prefilledChildren = childrenCountFromGuestsGroup(guestsGroup);
  // Вместимость выбранных услуг: детей не меньше самого большого минимума и не больше самого малого максимума.
  const minChildren = Math.max(1, ...initialOffers.map((offer) => offer.minChildren ?? 1));
  const maxChildren = Math.min(500, ...initialOffers.map((offer) => offer.maxChildren ?? 500));
  // Пока родитель не менял число сам, берём выбранное на шаге 2, но в пределах вместимости.
  const [childrenInput, setChildren] = useState(guestForm?.children ?? "");
  const children = childrenInput || (prefilledChildren == null ? "" : String(Math.max(minChildren, Math.min(maxChildren, prefilledChildren))));
  // Пока родитель не менял число сам, взрослых столько, сколько в семье.
  const [adultsInput, setAdults] = useState(guestForm?.adults ?? "");
  const [familyAdults, setFamilyAdults] = useState(1);
  const adults = adultsInput || String(familyAdults);
  const [name, setName] = useState(guestForm?.name ?? "");
  const [phone, setPhone] = useState(guestForm?.phone ?? "");
  const [wishes, setWishes] = useState(guestForm?.wishes ?? "");
  const [address, setAddress] = useState(guestForm?.address ?? "");
  const needsAddress = venueMode === "HOME" || venueMode === "OUTDOOR";
  // Once the signed-in form holds the values, they no longer need to stay on the device.
  useEffect(() => {
    if (authenticated && ownerId) forgetGuestReviewForm(citySlug);
  }, [authenticated, ownerId, citySlug]);

  useEffect(() => {
    if (!authenticated || sent) return;
    let active = true;
    // One private GET: contact from the parent's last party or verified profile.
    partyRequest<{ name: string | null; phone: string | null }>("/api/parent/parties/contact-prefill", "GET")
      .then((prefill) => {
        if (!active) return;
        if (prefill.name) setName((current) => current || prefill.name!);
        if (prefill.phone) setPhone((current) => current || prefill.phone!);
      })
      .catch(() => { /* Prefill is optional; the parent can type the contact. */ });
    return () => { active = false; };
  }, [authenticated, sent]);
  const [error, setError] = useState<string | null>(null);
  const [availability, setAvailability] = useState<"AVAILABLE" | "UNAVAILABLE" | "UNKNOWN" | "LOADING" | null>(null);
  const [suggestedSlots, setSuggestedSlots] = useState<Array<{ start: string; end: string }>>([]);
  const [slotMode, setSlotMode] = useState<"SCHEDULED" | "REQUEST_ONLY" | null>(null);
  const [slotsKey, setSlotsKey] = useState("");

  useEffect(() => {
    if (!scope || sent) return;
    let active = true;
    const key = partyReviewStorageKey(scope);
    async function restore() {
      const flow = flowStateRef.current;
      if (flow.scope !== scope) {
        Object.assign(flow, { scope, draft: null, pending: null, key: null, submitted: false });
      }
      flow.rememberDraft = (id) => {
        try { localStorage.setItem(key, id); } catch { /* Storage is optional. */ }
      };
      let id = flow.draft?.id;
      try { id ??= localStorage.getItem(key) ?? undefined; } catch { /* Storage is optional. */ }
      if (!id) {
        if (active) setRestoreState("ready");
        return;
      }
      function clearUnavailableDraft() {
        forgetReviewDraft(scope);
        Object.assign(flow, { draft: null, pending: null, key: null, submitted: false });
        setReview(null);
        onCompositionSaved(false);
        setRestoreState("ready");
        setError("Прежний черновик недоступен. Сохраните состав, чтобы создать новый.");
      }
      try {
        const draft = await partyRequest<PartyReviewDraft>("/api/parent/parties/" + encodeURIComponent(id), "GET");
        if (!active) return;
        flow.draft = draft;
        if (draft.status !== "DRAFT" && draft.status !== "CANCELLED") {
          flow.submitted = true;
          forgetReviewDraft(scope);
          onSent();
        } else if (draft.status === "CANCELLED") {
          clearUnavailableDraft();
        } else {
          // A newer DRAFT version proves an old attempted submission cannot win its CAS.
          if (flow.pending && flow.pending.version !== draft.version) {
            flow.pending = null;
            flow.key = null;
          }
          const hasAnchor = draft.items.some(item => item.role === "ANCHOR");
          setReview(hasAnchor || draft.packageAddonSnapshot != null ? draft : null);
          const savedWishes = draft.items.find(item => item.role === "ANCHOR")?.note;
          if (savedWishes) setWishes(current => current || savedWishes);
          onCompositionSaved(hasAnchor);
          if (hasAnchor && draft.eventDate) setDate(draft.eventDate.slice(0, 10));
          if (draft.venueAddress) setAddress(current => current || draft.venueAddress!);
          setRestoreState("ready");
        }
      } catch (cause) {
        if (!active) return;
        if (cause instanceof PartyRequestError && cause.status === 404) clearUnavailableDraft();
        else setRestoreState("error");
      }
    }
    void restore();
    return () => { active = false; };
  }, [scope, sent, flowStateRef, onSent, onCompositionSaved, restoreAttempt]);

  async function changeIncluded(itemId: string, replacementOfferId?: string, undo?: true) {
    const flow = flowStateRef.current;
    if (!flow.draft || flow.pending || busy || restoreState !== "ready") return;
    onBusyChange(true);
    setError(null);
    try {
      const updated = await partyRequest<PartyReviewDraft>("/api/parent/parties/" + encodeURIComponent(flow.draft.id), "PATCH", {
        version: flow.draft.version, packageChange: { itemId, replacementOfferId, undo },
      });
      flow.draft = updated;
      setReview(updated);
      setPackageReplacement(null);
      setPackageOfferId("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить изменение");
      setRestoreState("loading");
      setRestoreAttempt(value => value + 1);
    } finally {
      onBusyChange(false);
    }
  }

  async function changeComposition(ids: string[]) {
    if (!anchor || busy || hasPackageChanges || restoreState !== "ready") return;
    onBusyChange(true);
    setError(null);
    const selectedCategories = new Set(candidates.filter(offer => ids.includes(offer.id)).map(offer => offer.category));
    try {
      const updated = await saveBirthdayComposition(flowStateRef.current, {
        citySlug, venueMode, anchorOfferId: anchor.id, addonOfferIds: ids,
        addonCategories: addonCategories.filter(category => !selectedCategories.has(category)),
      }, partyRequest, date && (!needsAgeInput || enteredAge != null) && (!needsNameInput || recipientName)
        ? { eventDate: date, childName: recipientName, childAge: recipientAge }
        : undefined);
      setReview(updated);
      onCompositionSaved(true);
      setCandidateId("");
      setReplacementId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить состав");
      setRestoreState("loading");
      setRestoreAttempt(value => value + 1);
    } finally {
      onBusyChange(false);
    }
  }

  async function changePackageAddons(selections: AddonSelection[]) {
    const flow = flowStateRef.current;
    if (!scope || busy || flow.submitted || restoreState !== "ready") return;
    const clearing = selections.length === 0;
    if (clearing) {
      if (!hasSavedPackageAddons || !review || !flow.draft) return;
    } else if (!anchor || !showPackageAddons || flow.pending || stalePackageAddons ||
      (!review && hasUnavailableSelection)) return;
    onBusyChange(true);
    setError(null);
    try {
      let updated: PartyReviewDraft;
      if (clearing) {
        updated = await clearBirthdayPackageAddons(flow);
      } else {
        if (!anchor) return;
        const packageAddons = { packageId: anchor.id, revision: anchor.packageAddonRevision ?? null, selections };
        updated = review && flow.draft
          ? await partyRequest<PartyReviewDraft>("/api/parent/parties/" + encodeURIComponent(flow.draft.id), "PATCH", {
            version: flow.draft.version, packageAddons,
          })
          : await saveBirthdayComposition(flow, {
            citySlug, venueMode, anchorOfferId: anchor.id, addonOfferIds: offers.slice(1).map(offer => offer.id),
            addonCategories, packageAddons,
          }, partyRequest, date && (!needsAgeInput || enteredAge != null) && (!needsNameInput || recipientName)
            ? { eventDate: date, childName: recipientName, childAge: recipientAge } : undefined);
      }
      flow.draft = updated;
      setReview(updated);
      if (anchor) onPackageAddons({ packageId: anchor.id, revision: anchor.packageAddonRevision ?? null, selections });
      onCompositionSaved(updated.items.some(item => item.role === "ANCHOR"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить дополнения");
      setRestoreState("loading");
      setRestoreAttempt(value => value + 1);
    } finally {
      onBusyChange(false);
    }
  }

  // Выбранные до заявки дополнения переносим в черновик тем же путём, что и правку на этом экране.
  // Одна попытка на каждый набор: ошибка не должна запускать сохранение по кругу.
  const appliedAddonsRef = useRef("");
  const wanted = packageAddons && packageAddons.packageId === anchor?.id ? packageAddons.selections : null;
  const wantedKey = wanted ? JSON.stringify(wanted) : "";
  const savedKey = JSON.stringify(packageAddonSelections);
  useEffect(() => {
    if (!wanted || !scope || busy || restoreState !== "ready" || !showPackageAddons || stalePackageAddons ||
        wantedKey === savedKey || appliedAddonsRef.current === wantedKey) return;
    appliedAddonsRef.current = wantedKey;
    void changePackageAddons(wanted);
    // changePackageAddons пересоздаётся на каждом рендере; повтор отсекает ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, savedKey, scope, busy, restoreState, showPackageAddons, stalePackageAddons]);

  // Получатель не выбран или не сохранился после перезагрузки: берём ребёнка из профиля.
  const askRecipient = !childName && !review?.childName;
  const [profileKids, setProfileKids] = useState<ProfileChildPayload[]>([]);
  const [pickedKidId, setPickedKidId] = useState<string | null>(null);
  useEffect(() => {
    if (!ownerId || !askRecipient) return;
    let active = true;
    void loadProfileChildren(ownerId).then((result) => {
      if (active) setProfileKids(result.children.filter((kid) => kid.name?.trim()));
    });
    return () => { active = false; };
  }, [ownerId, askRecipient]);
  const pickedKid = !askRecipient ? null
    : profileKids.find((kid) => kid.id === pickedKidId) ?? (profileKids.length === 1 ? profileKids[0] : null);

  // Взрослые: столько, сколько в семейном профиле; поле остаётся редактируемым.
  useEffect(() => {
    if (!authenticated || sent) return;
    let active = true;
    fetch("/api/family", { credentials: "same-origin", cache: "no-store" })
      // Семьи выключены флагом (404): взрослый один, сам родитель.
      .then((response) => response.ok ? response.json() : response.status === 404 ? {} : null)
      .then((data: { family?: { adults?: unknown[] } | null } | null) => {
        if (active && data) setFamilyAdults(Math.max(1, data.family?.adults?.length ?? 1));
      })
      .catch(() => { /* Prefill is optional. */ });
    return () => { active = false; };
  }, [authenticated, sent]);

  const age = childAgeYearsOnDate(childBirthDateIso ?? pickedKid?.birthDate.slice(0, 10) ?? null, date) ??
    (statedAgeYears != null && statedAgeYears <= 20 ? statedAgeYears : null);
  const savedAgeDate = review?.eventDate?.slice(0, 10);
  const needsAgeInput = age == null && (review?.childAge != null ? savedAgeDate !== date : restoredRecipient?.age);
  const needsNameInput = askRecipient && !pickedKid && restoredRecipient?.name;
  const recipientName = childName || review?.childName || pickedKid?.name?.trim() || updatedName.trim() || null;
  const enteredAge = /^(0|[1-9]|1[0-9]|20)$/.test(updatedAge) ? Number(updatedAge) : null;
  const recipientAge = age ?? (savedAgeDate === date ? review?.childAge ?? enteredAge : enteredAge);

  const anchorOfferId = offers[0]?.id;
  const checkVenue = venueMode === "VENUE" || venueMode === "PACKAGE";
  const partySize = Number(children) + Number(adults);

  useEffect(() => {
    if (!checkVenue || !anchorOfferId || !date || !timeFrom || !timeTo ||
        timeFrom >= timeTo || !children || !adults || !Number.isFinite(partySize) ||
        partySize < 1 || partySize > 1000) {
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const query = new URLSearchParams({
          offerId: anchorOfferId, date, timeFrom, timeTo,
          childrenCount: children, adultsCount: adults,
        });
        const response = await fetch("/api/public/party-availability?" + query, {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("Preview unavailable");
        const result: { availability?: string } = await response.json();
        if (!controller.signal.aborted) {
          setLastPreviewKey([anchorOfferId, checkVenue, date, timeFrom, timeTo, children, adults].join("|"));
          setAvailability(
            result.availability === "AVAILABLE" || result.availability === "UNAVAILABLE"
              ? result.availability : "UNKNOWN"
          );
        }
      } catch {
        if (!controller.signal.aborted) {
          setLastPreviewKey([anchorOfferId, checkVenue, date, timeFrom, timeTo, children, adults].join("|"));
          setAvailability("UNKNOWN");
        }
      }
    }, 350);
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [anchorOfferId, checkVenue, date, timeFrom, timeTo, children, adults, partySize]);

  // The free-slot hint depends on the length of the party, not on its start:
  // moving the start time keeps the same request and does not refetch.
  const slotGuests = Number(children) + Number(adults);
  const slotDurationMinutes = partyDurationMinutes(timeFrom, timeTo);
  const packageTimeTooShort = hasPackageAddons && slotDurationMinutes < minPackageMinutes;
  useEffect(() => {
    const guests = slotGuests;
    const durationMinutes = slotDurationMinutes;
    if (!checkVenue || !anchorOfferId || !date || !children || !adults ||
        !Number.isInteger(guests) || guests < 1 || guests > 1000 ||
        durationMinutes < 30 || durationMinutes > 720) {
      setSuggestedSlots([]); setSlotMode(null); setSlotsKey("");
      return;
    }
    const currentKey = [citySlug, anchorOfferId, date, durationMinutes, guests].join("|");
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ citySlug, offerId: anchorOfferId, day: date,
          durationMinutes: String(durationMinutes), guestCount: String(guests) });
        const response = await fetch("/api/public/birthday/availability?" + qs, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Slot preview unavailable");
        const result: { mode?: string; slots?: Array<{ start: string; end: string }> } = await response.json();
        if (!controller.signal.aborted) {
          setSuggestedSlots(Array.isArray(result.slots) ? result.slots.slice(0, 20) : []);
          setSlotMode(result.mode === "SCHEDULED" ? "SCHEDULED" : "REQUEST_ONLY");
          setSlotsKey(currentKey);
        }
      } catch {
        if (!controller.signal.aborted) { setSuggestedSlots([]); setSlotMode("REQUEST_ONLY"); setSlotsKey(currentKey); }
      }
    }, 350);
    return () => { clearTimeout(timeout); controller.abort(); };
    // children/adults are read only through slotGuests and the presence guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citySlug, anchorOfferId, checkVenue, date, slotDurationMinutes, slotGuests, Boolean(children), Boolean(adults)]);

  const previewKey = [anchorOfferId, checkVenue, date, timeFrom, timeTo, children, adults].join("|");
  const [lastPreviewKey, setLastPreviewKey] = useState("");
  const visibleAvailability = checkVenue && children && adults
    ? previewKey === lastPreviewKey ? availability : "LOADING"
    : null;


  // Дата, время и число детей уже выбраны на шагах: показываем строкой, поля открываются по «Изменить».
  const [editDetails, setEditDetails] = useState(false);
  const detailsProblem = !date ? "Укажите дату праздника"
    : !(Number(children) >= 1) ? "Укажите число детей"
      : Number(children) > maxChildren ? `Услуга рассчитана максимум на ${maxChildren} детей`
        : Number(children) < minChildren ? `Услуга рассчитана минимум на ${minChildren} детей`
      : !timeFrom || !timeTo || timeTo <= timeFrom ? "Окончание должно быть позже начала" : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || unsupportedPackageChanges || stalePackageAddons || packageTimeTooShort || !offers.length || hasUnavailableSelection || (scope && restoreState !== "ready")) return;
    if (detailsProblem) { setError(detailsProblem); setEditDetails(true); return; }
    if (!authenticated) {
      saveGuestReviewForm(citySlug, { date, timeFrom, timeTo, children, adults, name, phone, wishes, address });
      requestLogin();
      return;
    }
    if (needsNameInput && !recipientName) {
      setError("Укажите имя ребёнка");
      return;
    }
    if (needsAgeInput && enteredAge == null) {
      setError("Укажите возраст ребёнка на дату праздника");
      return;
    }
    // Маска показывает «+375» и в пустом поле, поэтому полноту номера проверяем здесь.
    if (phone.replace(/\D/g, "").length < 11) { setError("Укажите телефон полностью"); return; }
    onBusyChange(true);
    setError(null);
    try {
      await submitBirthdayParty(flowStateRef.current, {
        citySlug, venueMode, eventDate: date, timeFrom, timeTo,
        childrenCount: Number(children), adultsCount: Number(adults),
        childName: recipientName, childAge: recipientAge,
        contactName: name, contactPhone: phone, anchorNote: wishes.trim() || null,
        venueAddress: needsAddress ? address.trim() : null,
        anchorOfferId: offers[0].id, addonOfferIds: offers.slice(1).map((offer) => offer.id),
        addonCategories, preservePackageComposition: hasPackageChanges || hasPackageAddons,
      });
      forgetReviewDraft(scope);
      onSent();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка отправки");
      if (cause instanceof PartyRequestError && cause.status === 409) {
        setRestoreState("loading");
        setRestoreAttempt(value => value + 1);
      }
    } finally {
      onBusyChange(false);
    }
  }

  if (sent) {
    // Read from the parent-owned ref so a remounted review step still links the same order.
    const partyId = submittedPartyId(flowStateRef.current);
    return <OpenScenario href={partyId ? "/me/birthdays/" + encodeURIComponent(partyId) : "/me/birthdays"} />;
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl space-y-7">
      <StepHeading title="Всё верно?" lead={offers.length > 1 || addonCategories.length > 0
        ? "Сначала заявку получит основной исполнитель. Остальным отправим после его подтверждения."
        : "Исполнитель подтвердит дату и цену."} />
      <div className="space-y-4">
        {offers.map((offer, index) => (
          <PartyOfferCard key={offer.id} offer={offer} type={index === 0 ? "base" : "addon"} selected
            priceText={offers.length > 1 ? priceLabel(offer) : null}
            selections={index === 0 ? packageAddonSelections : undefined}
            onSelections={index === 0 ? (next) => void changePackageAddons(next) : undefined}>
            {pendingReplacementIds.has(offer.id) && <p className={"m-0 " + HINT}>
              Предлагаемая замена. Изменение требует согласования стоимости
            </p>}
            {index > 0 && scope && !hasPackageChanges && <div className="flex flex-wrap gap-2">
              <Button type="button" variant="ghost" className={SOFT} disabled={busy || restoreState !== "ready"}
                onClick={() => { setReplacementId(offer.id); setCandidateId(""); }}>Заменить</Button>
              <Button type="button" variant="ghost" className={SOFT} disabled={busy || restoreState !== "ready"}
                onClick={() => void changeComposition((savedIds ?? offers.slice(1).map(item => item.id))
                  .filter((id): id is string => Boolean(id && id !== offer.id)))}>Удалить</Button>
            </div>}
          </PartyOfferCard>
        ))}
      </div>
      <div className="rounded-[20px] bg-[#F6F1E9] p-4">
        <div>
          <p className="text-sm text-[#6F675F]" data-price-kind={priceView.kind}>{priceView.title}</p>
          {estimate && hasExactPrice && <p className="mt-1 text-sm">
            Фиксированные цены: {estimate.exactByn.toLocaleString("ru-RU")} BYN
          </p>}
          {estimate && hasFromPrice && <p className="mt-1 text-sm">
            Начальные цены: от {estimate.fromByn.toLocaleString("ru-RU")} BYN
          </p>}
          <p className="m-0 mt-1 text-[22px] font-bold">{money(priceView.amount)}</p>
          {priceView.hint && <p className="mt-1 text-sm text-[#6F675F]">{priceView.hint}</p>}
          {total.hasUnknownPrices && (
            <p className="mt-2 text-sm text-[#6F675F]">Некоторые услуги рассчитываются индивидуально и в эту сумму не включены, поэтому окончательная сумма пока неизвестна.</p>
          )}
          {budgetWarning && (
            <p role="note" className="mt-3 rounded-[20px] bg-[#FFF4E0] p-4 text-sm text-[#8A4B00]">{budgetWarning}</p>
          )}
        </div>
      </div>
      <PackageCompositionPanel items={packageItems} hasChanges={hasPackageChanges}
        originalPrice={originalPackagePrice} originalIsFrom={anchor?.priceMode === "FROM" || anchor?.priceMode === "RANGE"}
        priceKnown={originalPackagePrice != null} currentPriceLabel={packageCurrentPriceLabel}
        disabled={busy || restoreState !== "ready"} busy={busy}
        replacementTarget={replacementTarget} replacementChoices={packageChoices}
        replacementOfferId={packageOfferId} onReplacementOfferChange={setPackageOfferId}
        onStartReplacement={(itemId) => { setPackageReplacement(itemId); setPackageOfferId(""); }}
        onCancelReplacement={() => setPackageReplacement(null)}
        onChange={(itemId, offerId, undo) => void changeIncluded(itemId, offerId, undo)} />
      {showPackageAddons && !stalePackageAddons && <PackageAddonList addons={publishedPackageAddons}
        selections={packageAddonSelections} disabled={!scope || busy || restoreState !== "ready" ||
          !anchor?.packageAddonRevision || Boolean(flowStateRef.current.pending)}
        onChange={selections => void changePackageAddons(selections)} />}
      {stalePackageAddons && <div role="alert" data-testid="stale-package-addons" className="space-y-2 rounded-[20px] bg-[#FFF4E0] p-4 text-sm text-amber-900">
        <p>Условия выбранных дополнений изменились. Прежний выбор сохранён, но отправить заявку по нему нельзя.</p>
        <Button type="button" variant="ghost" className={SOFT} disabled={!scope || !review || !flowStateRef.current.draft || busy || restoreState !== "ready"}
          onClick={() => void changePackageAddons([])}>Очистить прежний выбор</Button>
        <Button type="button" variant="ghost" onClick={() => window.location.reload()}>Обновить каталог</Button>
      </div>}
      {packageAddonSnapshot && <div className="space-y-1 rounded-[20px] bg-[#F6F1E9] p-4 text-sm">
        <p className="font-semibold">Дополнения владельца пакета</p>
        {stalePackageAddons && <ul>{packageAddonSnapshot.lines.map(line => <li key={line.addonId}>
          {line.title} × {line.quantity} · {line.linePriceByn === null ? "Цена по запросу" : line.linePriceByn + " BYN"}
        </li>)}</ul>}
        <p>Стоимость дополнений: {packageAddonSnapshot.totalPriceByn === null
          ? Number(packageAddonSnapshot.knownPriceByn) > 0
            ? packageAddonSnapshot.knownPriceByn + " BYN + услуги по запросу" : "По запросу"
          : packageAddonSnapshot.totalPriceByn + " BYN"}</p>
        <p>Дополнительное время: {packageAddonSnapshot.totalDurationMinutes === null
          ? packageAddonSnapshot.knownDurationMinutes > 0
            ? packageAddonSnapshot.knownDurationMinutes + " мин + время по согласованию" : "По согласованию"
          : packageAddonSnapshot.totalDurationMinutes + " мин"}</p>
        {packageAddonSnapshot.baseDurationMinutes !== null && <p>Длительность пакета с дополнениями: {
          packageAddonSnapshot.totalDurationMinutes === null ? "от " : ""}{minPackageMinutes} мин</p>}
        {packageAddonSnapshot.baseDurationMinutes === null && <p>Общую длительность пакета уточнит исполнитель.</p>}
        <p>Все дополнения согласует владелец пакета.</p>
      </div>}
      {hasPackageChanges && <p role="status" className="text-sm text-muted-foreground">
        {unsupportedPackageChanges ? "Согласование изменений выездного пакета пока недоступно. Состав сохранён в черновике. Чтобы отправить заявку, верните изменённые компоненты." :
          "Изменение требует согласования стоимости. Запрос получит владелец пакета; услуги других исполнителей согласуются отдельно."}
      </p>}
      {!authLoading && !authenticated && anchor && <Button type="button" variant="ghost" className={SOFT + " h-auto min-h-11 whitespace-normal"} onClick={requestLogin}>
        Войти, чтобы редактировать и сохранить состав
      </Button>}
      {selectedBaseId && !anchor && <p role="status" className="text-sm text-muted-foreground">
        Основное предложение пока недоступно. Вернитесь к выбору, если оно не появится после загрузки каталога.
      </p>}
      {scope && restoreState === "loading" && <p role="status" className="text-sm text-muted-foreground">
        Восстанавливаем черновик…
      </p>}
      {scope && restoreState === "error" && <div role="alert">
        Не удалось восстановить черновик.
        <Button type="button" variant="ghost" className={SOFT} onClick={() => setRestoreAttempt(value => value + 1)}>Повторить</Button>
      </div>}
      {hasUnavailableSelection && !hasPackageChanges && <div role="alert">
        Некоторые сохранённые услуги больше не доступны.
        <Button type="button" variant="ghost" className={SOFT} disabled={busy || restoreState !== "ready"}
          onClick={() => void changeComposition(offers.slice(1).map(offer => offer.id))}>Убрать недоступные</Button>
      </div>}
      {scope && anchor && !hasPackageChanges && candidates.some(offer => !offers.some(selected => selected.id === offer.id)) && (
        <div className="grid min-w-0 grid-cols-1 gap-2">
          <label className={FIELD}>
            {replacementId ? "Новая услуга взамен выбранной" : "Дополнительная услуга"}
            <select className={INPUT}
              value={candidateId} onChange={event => setCandidateId(event.target.value)} disabled={busy || restoreState !== "ready"}>
              <option value="">Выберите услугу</option>
              {candidates.filter(offer => !offers.some(selected => selected.id === offer.id)).map(offer => (
                <option key={offer.id} value={offer.id}>{offer.title} · {catalogPriceLabel(offer)}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" className={SOFT} disabled={!candidateId || busy || hasUnavailableSelection || restoreState !== "ready"}
              onClick={() => void changeComposition(replacementId
                ? offers.slice(1).map(offer => offer.id === replacementId ? candidateId : offer.id)
                : [...offers.slice(1).map(offer => offer.id), candidateId])}>
              {replacementId ? "Сохранить замену" : "Добавить"}
            </Button>
            {replacementId && <Button type="button" variant="ghost" className={SOFT}
              onClick={() => { setReplacementId(null); setCandidateId(""); }}>Отмена</Button>}
          </div>
        </div>
      )}
      {scope && anchor && !review && <Button type="button" variant="ghost" className={SOFT + " w-full"} disabled={busy || restoreState !== "ready"}
        onClick={() => void changeComposition(offers.slice(1).map(offer => offer.id))}>Сохранить состав</Button>}
      {addonCategories.length > 0 && <div className="rounded-[20px] bg-[#F6F1E9] p-4 text-[14px] text-[#141210]">
        Дополнительно подберём исполнителей: {addonCategories.map((category) => CATEGORY_LABELS[category]).join(", ")}. Приглашения отправим после подтверждения основной услуги.
      </div>}
      <form className="space-y-4 rounded-[24px] bg-[#FFE8DC] p-4" onSubmit={handleSubmit}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="t-section text-[#141210]">Данные для заявки</h3>
          <button type="button" onClick={() => setEditDetails(true)} className="min-h-11 shrink-0 text-[15px] font-semibold text-[#A84A22]">Изменить</button>
        </div>
        <fieldset disabled={busy || Boolean(scope && restoreState !== "ready")} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <p className="m-0 whitespace-nowrap rounded-[20px] bg-white p-4 text-[14px] font-semibold sm:col-span-2">
            {date ? new Date(`${date}T00:00:00Z`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" }) : "Дата не выбрана"}, {timeFrom}–{timeTo}{children ? `, детей: ${children}` : ""}
          </p>
          {children && detailsProblem && <p role="alert" className="m-0 text-[15px] text-[#B42318] sm:col-span-2">{detailsProblem}. Нажмите «Изменить».</p>}
          {askRecipient && profileKids.length > 0 && <div className={FIELD + " sm:col-span-2"}>Для кого праздник
            <div className="flex flex-wrap gap-2">
              {profileKids.map((kid) => <button key={kid.id} type="button" aria-pressed={pickedKid?.id === kid.id}
                onClick={() => { setPickedKidId(kid.id); setUpdatedName(""); setUpdatedAge(""); }}
                className={stepChipClass(pickedKid?.id === kid.id)}>{kid.name}</button>)}
            </div>
          </div>}
          {needsNameInput && <label className={FIELD}>
            Имя ребёнка
            <input required maxLength={120} value={updatedName}
              onChange={event => setUpdatedName(event.target.value)} className={FORM_INPUT} />
          </label>}
          {needsAgeInput && <label className={FIELD}>
            Возраст ребёнка на дату праздника
            <input required type="number" min="0" max="20" value={updatedAge}
              onChange={event => setUpdatedAge(event.target.value)} className={FORM_INPUT} />
          </label>}
          <div className={COUNTER + " sm:col-span-2"}>Количество взрослых
            <RsStepper label="Взрослых" min={0} max={500} value={Number(adults)} onChange={(n) => setAdults(String(n))} />
          </div>
          <label className={FIELD}>Ваше имя<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} className={FORM_INPUT} /></label>
          <label className={FIELD + " sm:col-span-2"}>Телефон<PhoneInputByMask aria-label="Телефон" valueE164={phone && !phone.startsWith("+") ? "+" + phone.replace(/\D/g, "") : phone} onChangeE164={setPhone} className={FORM_INPUT} /></label>
          <label className={FIELD + " sm:col-span-2"}><span>Пожелания для исполнителей <span className={HINT}>(необязательно)</span></span>
            <textarea maxLength={500} rows={3} value={wishes} onChange={e => setWishes(e.target.value)}
              placeholder="Тема праздника, любимые герои, аллергии, особенности детей"
              className={FORM_INPUT + " h-auto min-h-[96px] py-3"} />
            <span className={HINT}>
              Увидят исполнители. Телефон и ссылки здесь не пишите.
            </span>
          </label>
          {needsAddress && <label className={FIELD + " sm:col-span-2"}>Адрес праздника
            <input required maxLength={300} autoComplete="street-address" value={address} onChange={e => setAddress(e.target.value)}
              placeholder="Улица, дом, квартира или место в парке" className={FORM_INPUT} />
          </label>}
          <p className={"m-0 sm:col-span-2 " + HINT}>
            Исполнитель увидит ваше имя, телефон{needsAddress ? " и адрес" : ""} только после того, как подтвердит заказ.
          </p>
        </fieldset>
        {checkVenue && slotsKey === [citySlug, anchorOfferId, date, slotDurationMinutes, slotGuests].join("|") &&
          suggestedSlots.length > 0 && (
          <div>
            <p className={"mb-2 " + SETTINGS_LABEL}>Возможное время праздника</p>
            <div className="flex flex-wrap gap-2">
              {suggestedSlots.map(slot => <button key={slot.start} type="button"
                onClick={() => { setTimeFrom(slot.start); setTimeTo(slot.end); }}
                className={stepChipClass(timeFrom === slot.start && timeTo === slot.end)}
                aria-label={`Выбрать время ${slot.start}–${slot.end}`}>
                {slot.start}–{slot.end}
              </button>)}
            </div>
            <p className="mt-2 text-[13px] text-[#6F675F]">Это предварительная доступность, не бронь. Исполнитель подтвердит время.</p>
          </div>
        )}
        {checkVenue && slotMode === "REQUEST_ONLY" && slotsKey && (
          <p className="text-[13px] text-[#6F675F]">Можно отправить запрос на выбранное время — исполнитель уточнит доступность.</p>
        )}
        {checkVenue && visibleAvailability && (
          <p role="status" className="rounded-[20px] bg-white p-4 text-sm text-stone-700">
            {visibleAvailability === "LOADING" ? "Проверяем доступность выбранного времени…" :
             visibleAvailability === "AVAILABLE" ? "Предварительно свободно на выбранное время. Окончательно подтвердит исполнитель." :
             visibleAvailability === "UNAVAILABLE" ? "По текущему расписанию время занято. Можно изменить дату или отправить запрос исполнителю для уточнения." :
             "Нельзя автоматически подтвердить доступность. Исполнитель уточнит её после получения заявки."}
          </p>
        )}
        {packageTimeTooShort && <p role="alert" className="text-sm text-destructive">Увеличьте длительность праздника: нужно не менее {minPackageMinutes} мин.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <button type="submit" disabled={busy || unsupportedPackageChanges || stalePackageAddons || packageTimeTooShort || authLoading || !offers.length || hasUnavailableSelection || Boolean(scope && restoreState !== "ready")} className={PRIMARY + " mt-0 whitespace-nowrap px-4"}>
          {busy ? "Отправляем…" : authenticated ? unsupportedPackageChanges ? "Отправка с изменённым составом недоступна" : (hasPackageChanges || hasPackageAddons) ? "Запросить согласование пакета" : "Отправить заявку" : "Войти и отправить заявку"}
        </button>
        <p className={"m-0 text-center " + HINT}>Это ещё не бронь и не оплата.</p>
      </form>
      {editDetails && (
        <ResponsiveOverlay open onOpenChange={(value) => { if (!value) setEditDetails(false); }}
          variant="framed" heightMode="content" title="Когда и сколько детей" a11yTitle="Когда и сколько детей"
          footer={<button type="button" onClick={() => { setError(detailsProblem); if (!detailsProblem) setEditDetails(false); }}
            className={PRIMARY + " mt-0"}>Готово</button>}>
          <div className="grid grid-cols-2 gap-3 px-5 py-4">
            <label className={FIELD + " col-span-2"}>Дата праздника<input type="date" value={date} onChange={e => { setDate(e.target.value); setUpdatedAge(""); }} className={INPUT} /></label>
            <label className={FIELD}>Начало<input type="time" value={timeFrom} onChange={e => setTimeFrom(e.target.value)} className={INPUT} /></label>
            <label className={FIELD}>Окончание<input type="time" value={timeTo} onChange={e => setTimeTo(e.target.value)} className={INPUT} /></label>
            <div className="col-span-2">
              <div className={COUNTER}>Количество детей
                <RsStepper soft label="Детей" min={minChildren} max={maxChildren} value={Number(children) || 0} onChange={(n) => setChildren(String(n))} />
              </div>
              {guestsGroup && <p className={"m-0 mt-1 " + HINT}>
                Вы указали {GUESTS_GROUP_LABELS[guestsGroup]} детей. {guestsGroup === "15plus" ? "Укажите точное число" : "Уточните, если знаете точнее"}
                {maxChildren < 500 ? `. Услуга вмещает до ${maxChildren}.` : ""}
              </p>}
            </div>
            {error && <p role="alert" className="col-span-2 m-0 text-[15px] text-[#B42318]">{error}</p>}
          </div>
        </ResponsiveOverlay>
      )}
    </section>
  );
}

/** Заявка ушла: сразу открываем сценарий праздника со статусами. */
function OpenScenario({ href }: { href: string }) {
  useEffect(() => { window.location.replace(href); }, [href]);
  return <p role="status" className="py-10 text-center text-[15px]">
    Заявка отправлена. <Link href={href} className="font-semibold underline">Открыть сценарий праздника</Link>
  </p>;
}
