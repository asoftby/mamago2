"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { BelarusianRubleIcon } from "@/components/icons/BelarusianRubleIcon";
import Link from "next/link";
import Image from "next/image";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { isAppMediaUrl } from "@/lib/media/isAppMediaUrl";

interface Offer {
  id: string;
  rating?: number;
  reviewsCount?: number;
  title: string;
  slug: string;
  kind: string;
  campProgramType?: string | null;
  durationType?: string | null;
  imageUrl?: string;
  description?: string;
  price?: number;
  category?: string;
  duration?: string;
}

interface PlaceOffersSectionProps {
  offers: Offer[];
  placeId: string;
  citySlug?: string;
}

export function PlaceOffersSection({
  offers,
  citySlug = "minsk",
}: PlaceOffersSectionProps) {
  if (offers.length === 0) return null;

  return (
    <section className="bg-white py-5">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-7">
        <h2 className={`mb-4 ${BLOCK_HEADING}`}>Что здесь есть</h2>
        <div className="grid gap-x-8 md:grid-cols-2">
          {offers.slice(0, 4).map((offer) => (
            <OfferRow key={offer.id} offer={offer} href={getOfferPublicPath(offer, citySlug)} />
          ))}
        </div>
      </div>
    </section>
  );
}

function OfferRow({ offer, href }: { offer: Offer; href: string }) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-3.5 py-2">
      <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-[#F6F1E9]">
        {offer.imageUrl && (
          isAppMediaUrl(offer.imageUrl)
            ? <img src={offer.imageUrl} alt="" className="h-full w-full object-cover" />
            : <Image src={offer.imageUrl} alt="" fill sizes="64px" className="object-cover" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold leading-tight tracking-[-0.01em] text-[#141210]">{offer.title}</span>
        <span className="mt-0.5 block text-[15px] text-[#5C544B]">
          {offer.price ? <>от {offer.price} <BelarusianRubleIcon /></> : null}
          {offer.rating != null && (offer.reviewsCount ?? 0) >= 5 ? ` · ★ ${offer.rating.toFixed(1)} (${offer.reviewsCount})` : ""}
        </span>
      </span>
    </Link>
  );
}
