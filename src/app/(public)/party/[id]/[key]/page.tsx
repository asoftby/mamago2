import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountPage } from "@/components/account/AccountPage";
import { PartyTimeline, type PartyTimelineItem } from "@/features/me/components/PartyTimeline";
import prisma from "@/lib/prisma";
import { PARTY_CATEGORY_LABELS } from "@/lib/offer/offerPagePackageComposition";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";
import { loadPartyFaces } from "@/server/birthday/partyFaces";
import { isPartyShareKey } from "@/server/birthday/partyShareLink";
import { wishlistEnabled } from "@/server/wishlist/wishlistPure";

export const dynamic = "force-dynamic";

// Capability URL: never indexed, never leaks the key via Referer.
export async function generateMetadata() {
  return {
    ...applyGlobalRobotsOverride({ title: "Сценарий праздника" }),
    robots: { index: false, follow: false },
    referrer: "no-referrer" as const,
  };
}

/** Forwarded scenario: no prices, phones, home address or actions of the parent. */
export default async function PartyScenarioPage({ params }: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await params;
  if (!isPartyShareKey(id, key)) notFound();
  const party = await prisma.partyOrder.findUnique({
    where: { id },
    select: {
      ownerUserId: true, status: true, childName: true, eventDate: true, timeFrom: true, timeTo: true,
      items: {
        orderBy: { position: "asc" },
        select: {
          id: true, role: true, status: true, category: true, offerId: true, confirmedBookingRequestId: true,
          packageComponentSnapshot: true, requests: { select: { id: true, offerId: true } },
        },
      },
    },
  });
  if (!party || party.status === "DRAFT") notFound();
  const cancelled = party.status === "CANCELLED";

  const offerOf = (item: (typeof party.items)[number]) =>
    item.requests.find((request) => request.id === item.confirmedBookingRequestId)?.offerId ?? item.offerId;
  const services = cancelled ? [] : party.items.filter((item) => item.role !== "INCLUDED" && item.status !== "CANCELLED");
  const faces = await loadPartyFaces(services.flatMap((item) => offerOf(item) ?? []));
  const label = (category: string) =>
    PARTY_CATEGORY_LABELS[category as keyof typeof PARTY_CATEGORY_LABELS] ?? "Услуга для праздника";
  const includes = party.items.flatMap((item) => item.role === "INCLUDED" && item.status !== "CANCELLED"
    ? [(item.packageComponentSnapshot as { title?: string } | null)?.title ?? label(item.category)] : []);

  const items: PartyTimelineItem[] = services.map((item) => {
    const face = faces.get(offerOf(item) ?? "");
    const confirmed = item.status === "CONFIRMED";
    return {
      id: item.id, title: face?.title ?? label(item.category),
      performer: face?.performer, image: face?.image, address: face?.address, program: face?.program,
      includes: item.role === "ANCHOR" ? includes : [],
      tone: confirmed ? "done" : "wait",
      status: confirmed ? "Подтверждено" : "Ждём подтверждения",
    };
  });

  const wishlist = !cancelled && party.eventDate && wishlistEnabled() ? await prisma.wishlist.findFirst({
    where: { ownerUserId: party.ownerUserId, eventDate: party.eventDate, status: "ACTIVE", visibility: { in: ["LINK", "PROFILE"] } },
    orderBy: { updatedAt: "desc" },
    select: { shareToken: true },
  }) : null;

  return (
    <AccountPage
      title={party.childName ? `Праздник: ${party.childName}` : "Праздник"}
      lead={(party.eventDate ? party.eventDate.toLocaleDateString("ru-RU", {
        weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "Дата уточняется") +
        (party.timeFrom ? " · " + party.timeFrom + (party.timeTo ? "–" + party.timeTo : "") : "")}
      className="max-w-3xl"
    >
      <div className="space-y-4">
        {cancelled ? <p role="status" className="rounded-[20px] bg-[#FFF4E0] p-4 text-[15px] text-[#8A4B00]">Праздник отменён.</p> : (
          <PartyTimeline time={party.timeFrom && party.timeTo ? `${party.timeFrom}–${party.timeTo}` : party.timeFrom} items={items} />
        )}
        {wishlist ? (
          <Link href={"/w/" + wishlist.shareToken}
            className="flex h-[52px] items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-white">
            Список желаний
          </Link>
        ) : null}
      </div>
    </AccountPage>
  );
}
