import type { BirthdayBuilderState, PlaceType } from "../types/builder";
import type { BirthdayGuestsGroup } from "../../types/birthday";

/** Query parameter: reopen a saved server draft (PartyOrder in DRAFT) in the builder. */
export const PARTY_BUILDER_DRAFT_PARAM = "draft";

export function partyDraftContinueHref(citySlug: string, partyId: string): string {
  return "/" + encodeURIComponent(citySlug) + "/birthday/make?" + PARTY_BUILDER_DRAFT_PARAM + "=" +
    encodeURIComponent(partyId);
}

/** One key format for the review step and for reopening a draft; drift would lose the draft. */
export function partyReviewScope(ownerId: string, citySlug: string, venueMode: string, baseId: string): string {
  return JSON.stringify([ownerId, citySlug, venueMode, baseId]);
}

export function partyReviewStorageKey(scope: string): string {
  return "mamago:party-review:" + scope;
}

export type RestorableDraft = {
  id: string;
  status: string;
  citySlug: string;
  venueMode: string;
  eventDate: string | null;
  childrenCount: number | null;
  items: Array<{ role: string; offerId: string | null }>;
  savedOffers?: Array<{ offerId: string }>;
};

const PLACE_TYPES: readonly PlaceType[] = ["VENUE", "PACKAGE", "HOME", "OUTDOOR"];

function guestsGroup(children: number | null): BirthdayGuestsGroup | null {
  if (children == null || children < 1) return null;
  if (children <= 5) return "up5";
  if (children <= 10) return "5-10";
  if (children <= 15) return "10-15";
  return "15plus";
}

/** ISO date → the range calendar's YYYY-(zero-based month)-D key. */
function calendarKey(iso: string | null): string | null {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return match ? match[1] + "-" + (Number(match[2]) - 1) + "-" + Number(match[3]) : null;
}

/**
 * A scenario that only collected offers has no composition yet: the first saved offer
 * able to lead a party becomes the base, the rest become add-ons (the builder drops
 * the incompatible ones). A draft with its own composition is returned unchanged.
 */
export function draftFromSavedOffers(
  draft: RestorableDraft, placeTypeOf: (offerId: string) => PlaceType | null,
): RestorableDraft {
  if (draft.items.length > 0) return draft;
  // The server lists saved offers newest first.
  const saved = [...(draft.savedOffers ?? [])].reverse().map((item) => item.offerId);
  const baseId = saved.find((id) => placeTypeOf(id));
  if (!baseId) return draft;
  return {
    ...draft,
    venueMode: placeTypeOf(baseId)!,
    items: [{ role: "ANCHOR", offerId: baseId },
      ...saved.filter((id) => id !== baseId).map((offerId) => ({ role: "STANDALONE", offerId }))],
  };
}

/** A draft without a chosen base or a known format cannot be reopened in the builder. */
export function canContinueDraft(draft: Pick<RestorableDraft, "status" | "venueMode" | "items">): boolean {
  return draft.status === "DRAFT" && PLACE_TYPES.some((type) => type === draft.venueMode) &&
    draft.items.some((item) => item.role === "ANCHOR" && Boolean(item.offerId));
}

/**
 * Builder state that reopens a saved draft on the review step. The review step then
 * restores the server draft itself (composition, package changes, recipient).
 * Returns null when the draft cannot be continued in the builder.
 */
export function builderStateFromDraft(
  current: BirthdayBuilderState, draft: RestorableDraft,
): BirthdayBuilderState | null {
  if (!canContinueDraft(draft)) return null;
  const placeType = PLACE_TYPES.find((type) => type === draft.venueMode);
  const anchor = draft.items.find((item) => item.role === "ANCHOR" && item.offerId);
  if (!placeType || !anchor?.offerId) return null;
  const dateKey = calendarKey(draft.eventDate);
  return {
    ...current,
    quiz: {
      ...current.quiz,
      // The recipient comes from the server draft, never from whoever used this device before.
      partyForChild: null,
      placeType,
      guestsGroup: guestsGroup(draft.childrenCount) ?? current.quiz.guestsGroup,
      dateRangeFrom: dateKey ?? current.quiz.dateRangeFrom,
      dateRangeTo: dateKey ?? current.quiz.dateRangeTo,
    },
    selection: {
      selectedBaseId: anchor.offerId,
      selectedAddonIds: draft.items.filter((item) => item.role === "STANDALONE" && item.offerId)
        .map((item) => item.offerId as string),
    },
    validation: { conflicts: [] },
    ui: { currentStep: "done" },
    partyPlanning: { ...current.partyPlanning, dateIso: draft.eventDate?.slice(0, 10) ?? current.partyPlanning.dateIso },
  };
}
