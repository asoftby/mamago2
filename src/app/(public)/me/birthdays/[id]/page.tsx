import { PARTY_CATEGORY_LABELS } from "@/lib/offer/offerPagePackageComposition";
import { loadPartyFaces } from "@/server/birthday/partyFaces";
import { partyShareKey } from "@/server/birthday/partyShareLink";
import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { redirect, notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { getBookingThreadIndicators, isDirectAvailableForBooking } from "@/server/services/direct/directBookingThread.service";
import { canContinueDraft, partyDraftContinueHref } from "@/features/birthday/builder/lib/partyDraftRestore";
import { getCurrentUser } from "@/lib/auth/server";
import { submittedCostOf } from "@/server/birthday/partyDraftEstimate";
import { readPartyOrder } from "@/server/birthday/partyDraft.service";
import { PartyApiError } from "@/server/birthday/partyDraft.validation";
import { partyCancelBlocker } from "@/server/birthday/partyCancelRules";
import { partyAlternativeBlocker } from "@/server/birthday/partyAlternativeRules";
import { partyPlanAgreeBlocker } from "@/server/birthday/partyPlanStatus";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { wishlistEnabled } from "@/server/wishlist/wishlistPure";
import { partyGiftsHref } from "@/features/wishlist/lib/wishlistView";
import {
  PartyOrderStatusScreen, type PartyOrderScreenData,
} from "@/features/me/components/PartyOrderStatusScreen";

/** Stages in which a performer's request is still alive and can be discussed. */
const CHAT_STAGES = ["SENT", "QUOTED", "AWAITING_RECONFIRM", "CONFIRMED"];

const categoryLabel = (category: string) =>
  PARTY_CATEGORY_LABELS[category as keyof typeof PARTY_CATEGORY_LABELS] ?? "Услуга для праздника";

type PageProps = { params: Promise<{ id: string }> };

export default async function MeBirthdayDetailPage({ params }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  let party: Awaited<ReturnType<typeof readPartyOrder>>;
  try {
    party = await readPartyOrder(user.id, id);
  } catch (error) {
    if (error instanceof PartyApiError && error.status === 404) notFound();
    throw error;
  }
  // Confirmed performers' public booking phones: after confirmation the parent agrees changes with them.
  // The winner of a candidate wave can be another offer than the one first chosen for the service.
  const confirmedOfferIds = party.items.flatMap((item) => {
    if (!item.confirmedBookingRequestId || item.role === "INCLUDED") return [];
    const won = item.requests.find((request) => request.id === item.confirmedBookingRequestId);
    const offerId = won?.offerId ?? item.offerId;
    return offerId ? [offerId] : [];
  });
  const faces = await loadPartyFaces([...new Set(
    party.items.flatMap((item) => item.offerId ? [item.offerId] : []).concat(confirmedOfferIds))]);
  const shareKey = party.status === "DRAFT" ? null : partyShareKey(party.id);
  const contactOffers = confirmedOfferIds.flatMap((offerId) => faces.get(offerId) ?? []);
  const includes = party.items.flatMap((item) => item.role === "INCLUDED" && item.status !== "CANCELLED"
    ? [(item.packageComponentSnapshot as { title?: string } | null)?.title ?? categoryLabel(item.category)] : []);
  // D-09: the parent sees why the performer cancelled, not only that the service is cancelled.
  const businessCancelledIds = party.items.flatMap((item) =>
    item.requests[0]?.partyCloseReason === "BUSINESS_CANCELLED" ? [item.requests[0].id] : []);
  const cancelActivities = businessCancelledIds.length ? await prisma.bookingActivity.findMany({
    where: { bookingId: { in: businessCancelledIds }, type: "STATUS_CHANGED", actorType: "BUSINESS" },
    orderBy: { createdAt: "asc" },
    select: { bookingId: true, payload: true },
  }) : [];
  const cancelReasons = new Map(cancelActivities.flatMap(({ bookingId, payload }) => {
    const value = payload as { toStage?: unknown; reason?: unknown } | null;
    return value?.toStage === "CANCELLED" && typeof value.reason === "string"
      ? [[bookingId, value.reason] as const] : [];
  }));
  const requestIds = party.items.flatMap((item) => item.requests.map((request) => request.id));
  const [chats, chatAvailable] = await Promise.all([
    getBookingThreadIndicators(requestIds, { customerUserId: user.id }),
    isDirectAvailableForBooking("OFFER"),
  ]);
  const normalized: PartyOrderScreenData = {
    id: party.id,
    childName: party.childName || "ребёнка",
    citySlug: party.citySlug,
    status: party.status,
    // The draft stays here too, so it can be cancelled as well as continued.
    continueHref: canContinueDraft(party) ? partyDraftContinueHref(party.citySlug, party.id) : null,
    version: party.version,
    cancelBlocker: partyCancelBlocker(party),
    contacts: contactOffers.map((face) => ({ title: face.performer ?? face.title, phone: face.phone })),
    // The plan summary is shown once the main service is confirmed (wave 3.3).
    planBlocker: party.status === "ANCHOR_CONFIRMED" ? partyPlanAgreeBlocker(party) : null,
    cost: (() => {
      const cost = submittedCostOf(party);
      return cost ? {
        confirmedByn: cost.confirmedByn, expectedQuoteByn: cost.expectedQuoteByn,
        catalogueByn: cost.exactByn + cost.fromByn, unknownCount: cost.unknownCount,
        unresolvedCount: cost.unresolvedCount, minimumByn: cost.minimumByn,
      } : null;
    })(),
    date: party.eventDate?.toISOString().slice(0, 10) ?? null,
    time: party.timeFrom && party.timeTo ? `${party.timeFrom}–${party.timeTo}` : party.timeFrom,
    giftsHref: wishlistEnabled()
      ? partyGiftsHref(party.childName || "ребёнка", party.eventDate?.toISOString().slice(0, 10) ?? null)
      : null,
    sharePath: shareKey ? `/party/${encodeURIComponent(party.id)}/${shareKey}` : null,
    savedOffers: party.savedOffers.map(saved => ({
      id: saved.offerId,
      title: saved.offer.title,
      href: getOfferPublicPath({ slug: saved.offer.slug },
        saved.offer.city?.slug ?? saved.offer.place?.city?.slug ?? party.citySlug),
    })),
    items: party.items.map((item) => {
      // Several companies may be answering one service: show the one that moved furthest,
      // and keep every other live offer visible so none expires unseen.
      const canAccept = (candidate: (typeof item.requests)[number]) => {
        const quote = candidate.partyQuotes[0];
        return candidate.partyStage === "QUOTED" && quote?.status === "ACTIVE" &&
          Boolean(quote.validUntil && quote.validUntil > new Date());
      };
      const request = item.requests.find((r) => r.id === item.confirmedBookingRequestId)
        ?? item.requests.find((r) => r.partyStage === "AWAITING_RECONFIRM")
        ?? item.requests.find(canAccept)
        ?? item.requests[0];
      const settled = item.confirmedBookingRequestId !== null || request?.partyStage === "AWAITING_RECONFIRM";
      const toRequest = (source: (typeof item.requests)[number]) => {
        const quote = source.partyQuotes[0];
        return {
          id: source.id, partyStage: source.partyStage,
          packageScope: readPackageChangeScope(source.bookingPriceSnapshot),
          businessCancelReason: cancelReasons.get(source.id) ?? null,
          chatThreadId: chats.get(source.id)?.threadId ?? null,
          canStartChat: chatAvailable && party.status !== "CANCELLED" &&
            CHAT_STAGES.includes(source.partyStage ?? ""),
          quote: quote ? {
            id: quote.id, version: quote.version, status: quote.status,
            priceByn: quote.priceByn?.toString() ?? null,
            declineReason: quote.declineReason, declineComment: quote.declineComment, changeReason: quote.changeReason, includes: quote.includes, prepaymentTerms: quote.prepaymentTerms,
            cancellationTerms: quote.cancellationTerms,
            validUntil: quote.validUntil?.toISOString() ?? null,
            canAccept: canAccept(source),
          } : null,
        };
      };
      const alternativeBlocker = partyAlternativeBlocker({
        orderStatus: party.status, role: item.role, itemStatus: item.status,
        confirmed: item.confirmedBookingRequestId !== null,
        hasActiveInvites: false, // rechecked on the server when the parent chooses
        openStages: item.requests.map((request) => request.partyStage),
      });
      const won = item.requests.find((r) => r.id === item.confirmedBookingRequestId);
      const offerId = won?.offerId ?? item.offerId;
      const face = offerId ? faces.get(offerId) : undefined;
      return {
        performer: face?.performer, image: face?.image, address: face?.address, program: face?.program,
        includes: item.role === "ANCHOR" ? includes : [],
        phone: won ? face?.phone ?? null : null,
        id: item.id, title: item.offer?.title ?? won?.offer?.title ?? categoryLabel(item.category),
        role: item.role, status: item.status, category: item.category,
        prepaidAt: item.prepaidAt?.toISOString() ?? null,
        alternative: alternativeBlocker === null ? "CHOOSE" as const : null,
        request: request ? toRequest(request) : null,
        otherOffers: settled ? [] : item.requests
          .filter((other) => other.id !== request?.id && canAccept(other))
          .map((other) => ({ ...toRequest(other), title: other.offer?.title ?? categoryLabel(item.category) })),
      };
    }),
  };
  return <PartyOrderStatusScreen party={normalized} />;
}
