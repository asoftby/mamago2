/**
 * Cost of a submitted party (everything after the draft). One pure function so the server
 * page and tests read the same numbers. The draft keeps its own estimate in `partyDraftEstimate.ts`;
 * this one only adds what the draft cannot know: confirmed prices and organiser quotes.
 *
 * Buckets, never mixed:
 *  - confirmedByn: services an organiser confirmed (the accepted quote price);
 *  - expectedQuoteByn: a live quote the parent has not got confirmed yet (counted in the
 *    expected total, shown apart from confirmed money);
 *  - exactByn / fromByn: catalogue prices of services nobody has quoted yet;
 *  - unknownCount: services without any price. An unknown price is never zero.
 */
export type CostMoney = string | number | { toString(): string } | null | undefined;

export type CostQuote = { status: string; priceByn: CostMoney };
export type CostRequest = { id: string; partyStage: string | null; partyQuotes: readonly CostQuote[] };
export type CostItem = {
  role: string;
  status: string;
  offerId: string | null;
  draftPriceModeSnapshot: string | null;
  offerPriceSnapshot: CostMoney;
  confirmedBookingRequestId?: string | null;
  requests?: readonly CostRequest[];
};

export type CostLineState = "CONFIRMED" | "QUOTED" | "CATALOGUE" | "ON_REQUEST" | "CLOSED";
export type SubmittedPartyCost = {
  confirmedByn: number;
  expectedQuoteByn: number;
  exactByn: number;
  fromByn: number;
  unknownCount: number;
  /** Services that failed and wait for a new choice: not in any total. */
  unresolvedCount: number;
  /** Everything known so far: confirmed + quotes + catalogue prices. */
  minimumByn: number;
  lines: Array<{ offerId: string | null; state: CostLineState; amount: number | null }>;
};

const OPEN_STAGES = ["SENT", "QUOTED", "AWAITING_RECONFIRM"];
const CLOSED_ITEM = ["CANCELLED", "DECLINED", "EXPIRED"];
const cents = (value: CostMoney): number | null => {
  if (value === null || value === undefined) return null;
  const n = Number(String(value));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/** The live quote of a not yet confirmed service: an accepted one wins, else the cheapest active one. */
function liveQuoteCents(item: CostItem): number | null {
  const found: Array<{ accepted: boolean; value: number }> = [];
  for (const request of item.requests ?? []) {
    if (!request.partyStage || !OPEN_STAGES.includes(request.partyStage)) continue;
    const quote = request.partyQuotes.find(q => q.status === "ACCEPTED" || q.status === "ACTIVE");
    const value = quote ? cents(quote.priceByn) : null;
    if (quote && value !== null) found.push({ accepted: quote.status === "ACCEPTED", value });
  }
  const accepted = found.filter(q => q.accepted);
  const pool = accepted.length ? accepted : found;
  return pool.length ? Math.min(...pool.map(q => q.value)) : null;
}

export function submittedPartyCost(input: {
  items: readonly CostItem[];
  /** Package add-ons chosen in the draft: a quote or confirmation of the package already contains them. */
  packageAddons?: { knownPriceByn: CostMoney; unknownPriceCount: number } | null;
  /** Fixed credit for removed package parts, already applied to the catalogue price of the package. */
  anchorCreditByn?: CostMoney;
  anchorRequiresQuote?: boolean;
}): SubmittedPartyCost {
  let confirmed = 0, quoted = 0, exact = 0, from = 0, unknown = 0, unresolved = 0;
  let anchorPriced = false;
  const lines: SubmittedPartyCost["lines"] = [];
  const credit = cents(input.anchorCreditByn) ?? 0;
  for (const item of input.items) {
    if (item.role === "INCLUDED") continue;
    if (CLOSED_ITEM.includes(item.status)) { lines.push({ offerId: item.offerId, state: "CLOSED", amount: null }); continue; }
    if (item.status === "NEEDS_DECISION") {
      unresolved++;
      lines.push({ offerId: item.offerId, state: "CLOSED", amount: null });
      continue;
    }
    if (item.status === "CONFIRMED") {
      const value = cents(item.offerPriceSnapshot);
      if (item.role === "ANCHOR") anchorPriced = true;
      if (value === null) { unknown++; lines.push({ offerId: item.offerId, state: "ON_REQUEST", amount: null }); }
      else { confirmed += value; lines.push({ offerId: item.offerId, state: "CONFIRMED", amount: value / 100 }); }
      continue;
    }
    const live = liveQuoteCents(item);
    if (live !== null) {
      if (item.role === "ANCHOR") anchorPriced = true;
      quoted += live;
      lines.push({ offerId: item.offerId, state: "QUOTED", amount: live / 100 });
      continue;
    }
    const mode = item.draftPriceModeSnapshot;
    let value = mode ? cents(item.offerPriceSnapshot) : null;
    if (item.role === "ANCHOR" && value !== null) value -= credit;
    if (item.role === "ANCHOR" && input.anchorRequiresQuote) value = null;
    if (value === null) { unknown++; lines.push({ offerId: item.offerId, state: "ON_REQUEST", amount: null }); continue; }
    if (mode === "EXACT" || mode === "FREE") exact += value; else from += value;
    lines.push({ offerId: item.offerId, state: "CATALOGUE", amount: value / 100 });
  }
  const addons = input.packageAddons;
  if (addons && !anchorPriced) {
    exact += cents(addons.knownPriceByn) ?? 0;
    unknown += addons.unknownPriceCount;
  }
  return {
    confirmedByn: confirmed / 100, expectedQuoteByn: quoted / 100, exactByn: exact / 100, fromByn: from / 100,
    unknownCount: unknown, unresolvedCount: unresolved,
    minimumByn: (confirmed + quoted + exact + from) / 100, lines,
  };
}
