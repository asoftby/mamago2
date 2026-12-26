"use client";

import { StepHeading } from "../StepHeading";
import { forgetGuestReviewForm, readGuestReviewForm, saveGuestReviewForm } from "../../lib/guestReviewForm";
import { partyReviewScope, partyReviewStorageKey } from "../../lib/partyDraftRestore";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import type { FormEvent, RefObject } from "react";
import type { BirthdayCatalogItem, PartyCategoryKey } from "../../lib/realCatalog";
import { catalogPriceLabel, catalogPriceSummary, partyBudgetWarning } from "../../lib/catalogSelection";
import { PartyRequestError, partyRequest, clearBirthdayPackageAddons, saveBirthdayComposition, submitBirthdayParty, submittedPartyId, type PartyFlowState, type PartyReviewDraft } from "../../lib/partySubmitFlow";
import { calendarDateKeyToIso, childAgeYearsOnDate, partyDurationMinutes } from "../../lib/partyDate";
import { partyPriceView } from "../../lib/partyPriceView";
import { PackageCompositionPanel } from "../PackageCompositionPanel";
import { PackageAddonList } from "../PackageAddonList";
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
  onBusyChange: (value: boolean) => void;
  sent: boolean;
  onSent: () => void;
};

function forgetReviewDraft(scope: string | null) {
  if (!scope) return;
  try { localStorage.removeItem(partyReviewStorageKey(scope)); } catch { /* Storage is optional. */ }
}

export function StepReview({
  offers: initialOffers, candidates, replacementCatalog = candidates, ownerId, restoredRecipient, selectedBaseId, onCompositionSaved, addonCategories: initialCategories = [], citySlug, dateIso, quizDateKey, maxBudget, timeStart, timeEnd, venueMode, childName, childBirthDateIso, statedAgeYears, guestsGroup = null,
  authenticated, authLoading, requestLogin, flowStateRef, busy, onBusyChange, sent, onSent,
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
  const [children, setChildren] = useState(guestForm?.children ?? (prefilledChildren == null ? "" : String(prefilledChildren)));
  const [adults, setAdults] = useState(guestForm?.adults ?? "");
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
      onCompositionSaved(updated.items.some(item => item.role === "ANCHOR"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить дополнения");
      setRestoreState("loading");
      setRestoreAttempt(value => value + 1);
    } finally {
      onBusyChange(false);
    }
  }

  const age = childAgeYearsOnDate(childBirthDateIso, date) ??
    (statedAgeYears != null && statedAgeYears <= 20 ? statedAgeYears : null);
  const savedAgeDate = review?.eventDate?.slice(0, 10);
  const needsAgeInput = age == null && (review?.childAge != null ? savedAgeDate !== date : restoredRecipient?.age);
  const needsNameInput = !childName && !review?.childName && restoredRecipient?.name;
  const recipientName = childName || review?.childName || updatedName.trim() || null;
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


  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || unsupportedPackageChanges || stalePackageAddons || packageTimeTooShort || !offers.length || hasUnavailableSelection || (scope && restoreState !== "ready")) return;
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
    if (timeTo <= timeFrom) { setError("Окончание должно быть позже начала"); return; }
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
    return <section role="status" className="mx-auto max-w-3xl space-y-4 py-10">
      <h2 className="text-[19px] font-semibold text-[#141210]">Заявка основному исполнителю отправлена</h2>
      <p>На ответ исполнителю отводится 2 рабочих часа (с 9:00 до 21:00), а если до праздника меньше трёх дней, то 1 час. Если он не ответит в срок, заявка закроется. Мы пришлём уведомление.</p>
      <p>Остальные выбранные услуги сохранены в празднике. Заявки по ним отправим автоматически, как только основной исполнитель подтвердит праздник.</p>
      <Link href={partyId ? "/me/birthdays/" + encodeURIComponent(partyId) : "/me/birthdays"}
        className="inline-flex rounded-full bg-primary px-6 py-3 font-semibold text-white">
        {partyId ? "Открыть праздник" : "Мои праздники"}
      </Link>
    </section>;
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-3xl space-y-7">
      <header className="space-y-3">
        <StepHeading title="Вы выбрали услуги" />
        <p className="text-stone-600">
          Сначала отправим заявку основному исполнителю. Остальные услуги сохранятся в празднике;
          дата и стоимость будут подтверждены исполнителем.
        </p>
      </header>
      <div className="overflow-hidden rounded-2xl border border-stone-200">
        {offers.map((offer, index) => (
          <div key={offer.id} className={"flex flex-wrap items-center justify-between gap-3 p-4 " +
            (index > 0 ? "border-t border-stone-200" : "")}>
            <div className="min-w-0">
              <p className="text-sm text-stone-500">{offer.businessName}</p>
              <h3 className="font-semibold">{offer.title}</h3>
              {pendingReplacementIds.has(offer.id) && <p className="text-sm text-muted-foreground">
                Предлагаемая замена. Изменение требует согласования стоимости
              </p>}
              {offer.productType === "PARTY_PACKAGE" && offer.includedCategories.length > 0 && (
                <p className="mt-1 text-xs text-stone-500">Включено несколько услуг в пакет</p>
              )}
            </div>
            <div className="min-w-0 break-words font-semibold">
              {priceLabel(offer)}
            </div>
            {index > 0 && scope && !hasPackageChanges && <div className="flex w-full flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={busy || restoreState !== "ready"}
                onClick={() => { setReplacementId(offer.id); setCandidateId(""); }}>Заменить</Button>
              <Button type="button" variant="ghost" disabled={busy || restoreState !== "ready"}
                onClick={() => void changeComposition((savedIds ?? offers.slice(1).map(item => item.id))
                  .filter((id): id is string => Boolean(id && id !== offer.id)))}>Удалить</Button>
            </div>}
          </div>
        ))}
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
        <Button type="button" variant="outline" disabled={!scope || !review || !flowStateRef.current.draft || busy || restoreState !== "ready"}
          onClick={() => void changePackageAddons([])}>Очистить прежний выбор</Button>
        <Button type="button" variant="ghost" onClick={() => window.location.reload()}>Обновить каталог</Button>
      </div>}
      {packageAddonSnapshot && <div className="space-y-1 rounded-[20px] border border-[#ECE6DD] p-3 text-sm">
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
      {!authLoading && !authenticated && anchor && <Button type="button" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal" onClick={requestLogin}>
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
        <Button type="button" variant="outline" onClick={() => setRestoreAttempt(value => value + 1)}>Повторить</Button>
      </div>}
      {hasUnavailableSelection && !hasPackageChanges && <div role="alert">
        Некоторые сохранённые услуги больше не доступны.
        <Button type="button" variant="outline" disabled={busy || restoreState !== "ready"}
          onClick={() => void changeComposition(offers.slice(1).map(offer => offer.id))}>Убрать недоступные</Button>
      </div>}
      {scope && anchor && !hasPackageChanges && candidates.some(offer => !offers.some(selected => selected.id === offer.id)) && (
        <div className="grid min-w-0 grid-cols-1 gap-2">
          <label className="grid min-w-0 grid-cols-1 gap-2">
            {replacementId ? "Новая услуга взамен выбранной" : "Дополнительная услуга"}
            <select className="min-w-0 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base"
              value={candidateId} onChange={event => setCandidateId(event.target.value)} disabled={busy || restoreState !== "ready"}>
              <option value="">Выберите услугу</option>
              {candidates.filter(offer => !offers.some(selected => selected.id === offer.id)).map(offer => (
                <option key={offer.id} value={offer.id}>{offer.title} · {catalogPriceLabel(offer)}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!candidateId || busy || hasUnavailableSelection || restoreState !== "ready"}
              onClick={() => void changeComposition(replacementId
                ? offers.slice(1).map(offer => offer.id === replacementId ? candidateId : offer.id)
                : [...offers.slice(1).map(offer => offer.id), candidateId])}>
              {replacementId ? "Сохранить замену" : "Добавить"}
            </Button>
            {replacementId && <Button type="button" variant="ghost"
              onClick={() => { setReplacementId(null); setCandidateId(""); }}>Отмена</Button>}
          </div>
        </div>
      )}
      {scope && anchor && !review && <Button type="button" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal" disabled={busy || restoreState !== "ready"}
        onClick={() => void changeComposition(offers.slice(1).map(offer => offer.id))}>Сохранить состав</Button>}
      {addonCategories.length > 0 && <div className="rounded-[20px] bg-[#F6F1E9] p-4 text-[14px] text-[#141210]">
        Дополнительно подберём исполнителей: {addonCategories.join(", ")}. Приглашения отправим после подтверждения основной услуги.
      </div>}
      <div className="rounded-[24px] bg-[#F6F1E9] p-5">
        <p className="text-sm text-stone-600" data-price-kind={priceView.kind}>{priceView.title}</p>
        {estimate && hasExactPrice && <p className="mt-1 text-sm">
          Фиксированные цены: {estimate.exactByn.toLocaleString("ru-RU")} BYN
        </p>}
        {estimate && hasFromPrice && <p className="mt-1 text-sm">
          Начальные цены: от {estimate.fromByn.toLocaleString("ru-RU")} BYN
        </p>}
        <p className="mt-1 text-2xl font-bold">{priceView.amount}</p>
        {priceView.hint && <p className="mt-1 text-sm text-stone-600">{priceView.hint}</p>}
        {total.hasUnknownPrices && (
          <p className="mt-2 text-sm text-stone-600">Некоторые услуги рассчитываются индивидуально и в эту сумму не включены, поэтому окончательная сумма пока неизвестна.</p>
        )}
        {budgetWarning && (
          <p role="note" className="mt-3 rounded-[20px] bg-[#FFF4E0] p-4 text-sm text-[#8A4B00]">{budgetWarning}</p>
        )}
      </div>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <h3 className="text-[19px] font-semibold text-[#141210]">Данные для заявки</h3>
        <fieldset disabled={busy || Boolean(scope && restoreState !== "ready")} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-sm">Дата праздника<input required type="date" value={date} onChange={e => { setDate(e.target.value); setUpdatedAge(""); }} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          {needsNameInput && <label className="text-sm">
            Имя ребёнка
            <input required maxLength={120} value={updatedName}
              onChange={event => setUpdatedName(event.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
          </label>}
          {needsAgeInput && <label className="text-sm">
            Возраст ребёнка на дату праздника
            <input required type="number" min="0" max="20" value={updatedAge}
              onChange={event => setUpdatedAge(event.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
          </label>}
          <label className="text-sm">Количество детей<input required type="number" min="1" max="500" value={children} onChange={e => setChildren(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
            {guestsGroup && <span className="mt-1 block text-xs text-muted-foreground">
              Вы указали {GUESTS_GROUP_LABELS[guestsGroup]} детей. {guestsGroup === "15plus" ? "Укажите точное число" : "Уточните, если знаете точнее"}
            </span>}</label>
          <label className="text-sm">Начало<input required type="time" value={timeFrom} onChange={e => setTimeFrom(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          <label className="text-sm">Окончание<input required type="time" value={timeTo} onChange={e => setTimeTo(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          <label className="text-sm">Количество взрослых<input required type="number" min="0" max="500" value={adults} onChange={e => setAdults(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          <label className="text-sm">Ваше имя<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          <label className="text-sm sm:col-span-2">Телефон<input required type="tel" maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" /></label>
          <label className="text-sm sm:col-span-2">Пожелания для исполнителей <span className="text-muted-foreground">(необязательно)</span>
            <textarea maxLength={500} rows={3} value={wishes} onChange={e => setWishes(e.target.value)}
              placeholder="Тема праздника, любимые герои, аллергии, особенности детей"
              className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
            <span className="mt-1 block text-xs text-muted-foreground">
              Увидят все выбранные исполнители. Телефон и ссылки не пишите: контакты откроются после подтверждения.
            </span>
          </label>
          {needsAddress && <label className="text-sm sm:col-span-2">Адрес праздника
            <input required maxLength={300} autoComplete="street-address" value={address} onChange={e => setAddress(e.target.value)}
              placeholder="Улица, дом, квартира или место в парке" className="mt-1.5 block min-h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 py-3 text-base" />
          </label>}
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Исполнитель увидит ваше имя, телефон{needsAddress ? " и адрес" : ""} только после того, как подтвердит заказ.
          </p>
        </fieldset>
        {checkVenue && slotsKey === [citySlug, anchorOfferId, date, slotDurationMinutes, slotGuests].join("|") &&
          suggestedSlots.length > 0 && (
          <div className="rounded-[20px] border border-[#ECE6DD] p-4">
            <p className="mb-2 text-sm font-semibold">Возможное время праздника</p>
            <div className="flex flex-wrap gap-2">
              {suggestedSlots.map(slot => <button key={slot.start} type="button"
                onClick={() => { setTimeFrom(slot.start); setTimeTo(slot.end); }}
                className="rounded-full border border-stone-300 px-3 py-2 text-sm hover:border-primary"
                aria-label={`Выбрать время ${slot.start}–${slot.end}`}>
                {slot.start}–{slot.end}
              </button>)}
            </div>
            <p className="mt-2 text-xs text-stone-500">Это предварительная доступность, не бронь. Исполнитель подтвердит время.</p>
          </div>
        )}
        {checkVenue && slotMode === "REQUEST_ONLY" && slotsKey && (
          <p className="text-xs text-stone-500">Можно отправить запрос на выбранное время — исполнитель уточнит доступность.</p>
        )}
        {checkVenue && visibleAvailability && (
          <p role="status" className="rounded-[20px] bg-[#F6F1E9] p-4 text-sm text-stone-700">
            {visibleAvailability === "LOADING" ? "Проверяем доступность выбранного времени…" :
             visibleAvailability === "AVAILABLE" ? "Предварительно свободно на выбранное время. Окончательно подтвердит исполнитель." :
             visibleAvailability === "UNAVAILABLE" ? "По текущему расписанию время занято. Можно изменить дату или отправить запрос исполнителю для уточнения." :
             "Нельзя автоматически подтвердить доступность. Исполнитель уточнит её после получения заявки."}
          </p>
        )}
        {packageTimeTooShort && <p role="alert" className="text-sm text-destructive">Увеличьте длительность праздника: нужно не менее {minPackageMinutes} мин.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <button type="submit" disabled={busy || unsupportedPackageChanges || stalePackageAddons || packageTimeTooShort || authLoading || !offers.length || hasUnavailableSelection || Boolean(scope && restoreState !== "ready")} className="h-14 w-full rounded-full bg-primary px-4 text-[17px] font-semibold text-white disabled:bg-[#ECE6DD] disabled:text-[#6F675F]">
          {busy ? "Отправляем…" : authenticated ? unsupportedPackageChanges ? "Отправка с изменённым составом недоступна" : (hasPackageChanges || hasPackageAddons) ? "Запросить согласование пакета" : "Отправить заявку основному исполнителю" : "Войти и отправить заявку"}
        </button>
        <p className="text-center text-xs text-muted-foreground">Сначала заявку получит основной исполнитель. Остальным отправим автоматически после его подтверждения. Бронь и оплата появятся только после подтверждения исполнителем.</p>
      </form>
    </section>
  );
}
