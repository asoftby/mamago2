import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { redirect, notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { readPartyOrder } from "@/server/birthday/partyDraft.service";
import { PartyApiError } from "@/server/birthday/partyDraft.validation";
import { partyCancelBlocker } from "@/server/birthday/partyCancelRules";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { wishlistEnabled } from "@/server/wishlist/wishlistPure";
import { partyGiftsHref } from "@/features/wishlist/lib/wishlistView";
import {
  PartyOrderStatusScreen, type PartyOrderScreenData,
} from "@/features/me/components/PartyOrderStatusScreen";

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
  const confirmedOfferIds = party.items.flatMap((item) =>
    item.confirmedBookingRequestId && item.offerId && item.role !== "INCLUDED" ? [item.offerId] : []);
  const contactOffers = confirmedOfferIds.length ? await prisma.offer.findMany({
    where: { id: { in: confirmedOfferIds } },
    select: { id: true, title: true, bookingPhone: true, contactPhone: true,
      place: { select: { title: true, phone: true } } },
  }) : [];
  const normalized: PartyOrderScreenData = {
    id: party.id,
    childName: party.childName || "ребёнка",
    status: party.status,
    version: party.version,
    cancelBlocker: partyCancelBlocker(party),
    contacts: contactOffers.map((offer) => ({
      title: offer.place?.title ?? offer.title,
      phone: offer.bookingPhone?.trim() || offer.contactPhone?.trim() || offer.place?.phone?.trim() || null,
    })),
    date: party.eventDate?.toISOString().slice(0, 10) ?? null,
    time: party.timeFrom && party.timeTo ? `${party.timeFrom}–${party.timeTo}` : party.timeFrom,
    giftsHref: wishlistEnabled()
      ? partyGiftsHref(party.childName || "ребёнка", party.eventDate?.toISOString().slice(0, 10) ?? null)
      : null,
    savedOffers: party.savedOffers.map(saved => ({
      id: saved.offerId,
      title: saved.offer.title,
      href: getOfferPublicPath({ slug: saved.offer.slug },
        saved.offer.city?.slug ?? saved.offer.place?.city?.slug ?? party.citySlug),
    })),
    items: party.items.map((item) => {
      const request = item.requests[0];
      const quote = request?.partyQuotes[0];
      return {
        id: item.id, title: item.offer?.title ?? item.category,
        role: item.role, status: item.status,
        request: request ? {
          id: request.id, partyStage: request.partyStage, packageScope: readPackageChangeScope(request.bookingPriceSnapshot),
          quote: quote ? {
            id: quote.id, version: quote.version, status: quote.status,
            priceByn: quote.priceByn?.toString() ?? null,
            declineReason: quote.declineReason, declineComment: quote.declineComment, changeReason: quote.changeReason, includes: quote.includes, prepaymentTerms: quote.prepaymentTerms,
            cancellationTerms: quote.cancellationTerms,
            validUntil: quote.validUntil?.toISOString() ?? null,
            canAccept: request.partyStage === "QUOTED" && quote.status === "ACTIVE" &&
              Boolean(quote.validUntil && quote.validUntil > new Date()),
          } : null,
        } : null,
      };
    }),
  };
  return <PartyOrderStatusScreen party={normalized} />;
}
