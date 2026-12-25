import { Prisma, type PartyOrderStatus } from "@prisma/client";
import { readPackageAddonSnapshot } from "@/lib/birthday/packageAddonSnapshot";
import { submittedPartyCost, type SubmittedPartyCost } from "@/lib/birthday/partyCost";

type EstimateItem = {
  role: string;
  offerId: string | null;
  draftPriceModeSnapshot: string | null;
  offerPriceSnapshot: Prisma.Decimal | null;
  packageComponentChange?: Prisma.JsonValue;
  status?: string;
  confirmedBookingRequestId?: string | null;
  requests?: { id: string; partyStage: string | null; partyQuotes: { status: string; priceByn: Prisma.Decimal | null }[] }[];
};

/** Package credit and "needs a quote" flag from the change records of the package parts. */
function packageChangeTotals(items: readonly EstimateItem[]) {
  let credit = new Prisma.Decimal(0);
  let requiresQuote = false;
  for (const item of items) {
    const change = item.packageComponentChange;
    if (!change || typeof change !== "object" || Array.isArray(change)) continue;
    if (change.requiresQuote === true) requiresQuote = true;
    if (typeof change.creditByn === "string") credit = credit.plus(change.creditByn);
  }
  return { credit, requiresQuote };
}

/**
 * Draft: the catalogue estimate. After submission: the same shape plus confirmed and quoted money,
 * so the parent still sees a total (known so far) instead of nothing.
 */
export function withDraftEstimate<T extends {
  status: PartyOrderStatus;
  packageAddonSnapshot?: Prisma.JsonValue;
  items: EstimateItem[];
}>(party: T) {
  if (party.status !== "DRAFT") {
    if (party.status === "CANCELLED" || party.items.some(item => item.status === undefined)) return party;
    const { credit, requiresQuote } = packageChangeTotals(party.items);
    const addons = readPackageAddonSnapshot(party.packageAddonSnapshot);
    const cost = submittedPartyCost({
      items: party.items.map(item => ({ ...item, status: item.status ?? "PLANNED" })),
      packageAddons: addons, anchorCreditByn: credit.toString(), anchorRequiresQuote: requiresQuote,
    });
    return { ...party, estimate: { ...cost, phase: "SUBMITTED" as const } };
  }
  let exactByn = new Prisma.Decimal(0);
  let fromByn = new Prisma.Decimal(0);
  let unknownCount = 0;
  const totals = packageChangeTotals(party.items);
  const credit = totals.credit;
  const requiresPackageQuote = totals.requiresQuote;
  const lines = party.items.flatMap((item) => {
    if (item.role === "INCLUDED") return [];
    const priceMode = item.draftPriceModeSnapshot;
    let price = priceMode ? item.offerPriceSnapshot : null;
    if (item.role === "ANCHOR" && price !== null) price = price.minus(credit);
    if (item.role === "ANCHOR" && requiresPackageQuote) price = null;
    const mode = price === null ? "ON_REQUEST"
      : priceMode === "EXACT" || priceMode === "FREE" ? "EXACT" : "FROM";
    const amount = price?.toNumber() ?? null;
    if (mode === "EXACT") exactByn = exactByn.plus(price ?? 0);
    else if (mode === "FROM") fromByn = fromByn.plus(price ?? 0);
    else unknownCount++;
    return [{ offerId: item.offerId, mode, amount }];
  });
  const packageAddons = readPackageAddonSnapshot(party.packageAddonSnapshot);
  // Keep the draft readable for explicit repair; submission still fails closed.
  if (party.packageAddonSnapshot != null && !packageAddons) unknownCount++;
  if (packageAddons) {
    exactByn = exactByn.plus(packageAddons.knownPriceByn);
    unknownCount += packageAddons.unknownPriceCount;
  }
  return { ...party, estimate: { minimumByn: exactByn.plus(fromByn).toNumber(), exactByn: exactByn.toNumber(), fromByn: fromByn.toNumber(), unknownCount, lines } };
}

/** The after-submission cost of a party read through `withDraftEstimate`; null for drafts. */
export function submittedCostOf(party: object): SubmittedPartyCost | null {
  const estimate = (party as { estimate?: SubmittedPartyCost & { phase?: string } }).estimate;
  return estimate?.phase === "SUBMITTED" ? estimate : null;
}
