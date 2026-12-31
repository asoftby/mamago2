import prisma from "@/lib/prisma";
import { programSteps } from "@/features/birthday/builder/lib/realCatalog";

/** What the scenario shows about each chosen offer: company, photo, address and published program. */
export async function loadPartyFaces(offerIds: string[]) {
  const offers = offerIds.length ? await prisma.offer.findMany({
    where: { id: { in: offerIds } },
    select: { id: true, title: true, coverImage: true, details: true, bookingPhone: true, contactPhone: true,
      place: { select: { title: true, phone: true, shortAddress: true, displayAddress: true } } },
  }) : [];
  return new Map(offers.map((offer) => [offer.id, {
    title: offer.title,
    performer: offer.place?.title ?? null,
    image: offer.coverImage,
    address: offer.place?.shortAddress ?? offer.place?.displayAddress ?? null,
    program: programSteps(offer.details),
    phone: offer.bookingPhone?.trim() || offer.contactPhone?.trim() || offer.place?.phone?.trim() || null,
  }]));
}
