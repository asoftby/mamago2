"use client";

import Link from "next/link";
import { ArrowLeftIcon, HeartFilledIcon, HeartIcon, ShareIcon } from "@/components/icons/solar";
import { useState } from "react";
import { useBackLink } from "@/components/ui/back-button";
import { cn } from "@/lib/utils";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { LocationMap, resolveRouteHref } from "@/components/shared/LocationBlock";
import { ShareModal } from "@/components/shared/ShareModal";
import { formatVenueAddressForPublicDisplay } from "@/lib/event/formatVenueAddressForDisplay";
import type { EventPageData } from "@/lib/event/eventPageTypes";
import { EventPriceNotes } from "./EventPriceNotes";
import { EventBlock } from "./EventBlock";

/** Back, share and save: the only actions above the cover. */
export function EventTopBar({ backHref, title, isSaved, savedLabel, onSave }: {
  backHref: string;
  title: string;
  isSaved: boolean;
  savedLabel?: string | null;
  onSave: () => void;
}) {
  const [shareOpen, setShareOpen] = useState(false);
  const goBack = useBackLink();
  const icon = "flex h-11 w-11 items-center justify-center rounded-full text-[#141210] hover:bg-[#F6F1E9]";
  return (
    // Phones already have back, share and save in the site header.
    <div className="mx-auto hidden w-full max-w-[1168px] px-4 py-3 lg:block">
      <div className="flex items-center">
        <Link href={backHref} onClick={goBack} className="flex h-11 items-center gap-2 font-semibold text-[#141210]">
          <ArrowLeftIcon className="h-5 w-5" aria-hidden />
          Назад
        </Link>
        <span className="flex-1" />
        <button type="button" onClick={() => setShareOpen(true)} aria-label="Поделиться" className={icon}>
          <ShareIcon className="h-[23px] w-[23px]" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onSave}
          aria-pressed={isSaved}
          aria-label={isSaved ? (savedLabel || "Сохранено") : "Сохранить"}
          title={isSaved ? (savedLabel || "Сохранено") : "Сохранить"}
          className={cn(icon, isSaved && "text-primary")}
        >
          {isSaved ? <HeartFilledIcon className="h-6 w-6" /> : <HeartIcon className="h-6 w-6" />}
        </button>
      </div>
      <ShareModal open={shareOpen} onOpenChange={setShareOpen} url={typeof window !== "undefined" ? window.location.href : ""} title={title} />
    </div>
  );
}

export function EventVenueBlock({ venue }: { venue: NonNullable<EventPageData["venue"]> }) {
  const address = venue.address ? formatVenueAddressForPublicDisplay(venue.address) : undefined;
  const routeHref = resolveRouteHref(venue);
  const dot = <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[#EF8759]" />;
  // District names are stored as adjectives («Центральный»).
  const district = venue.district && (/район/i.test(venue.district) ? venue.district : `${venue.district} район`);
  const action = "inline-flex h-11 items-center rounded-full bg-[#F6F1E9] px-[18px] text-[15.5px] font-medium text-[#141210] hover:bg-[#ECE6DD]";
  return (
    <EventBlock title="Где">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-[rgba(20,18,16,0.1)] bg-[#F6F1E9] text-[20px] font-semibold text-[#5C544B]">
          {venue.logoUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={venue.logoUrl} alt="" className="h-full w-full object-cover" />
            : venue.name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-medium leading-snug text-[#141210]">{venue.name}</p>
          {address && <p className="text-[15px] leading-snug text-[#5C544B]">{address}</p>}
          {(venue.metro || district) && (
            <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[14px] leading-5 text-[#5C544B]">
              {venue.metro && (
                <li className="flex items-center gap-1.5">
                  {dot}
                  <span className="sr-only">Метро </span>
                  {venue.metro}
                </li>
              )}
              {district && (
                <li className="flex items-center gap-1.5">
                  {dot}
                  {district}
                </li>
              )}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {venue.placeHref && <Link href={venue.placeHref} className={action}>Подробнее</Link>}
            {routeHref && <a href={routeHref} target="_blank" rel="noopener noreferrer" className={action}>Маршрут</a>}
          </div>
        </div>
      </div>
      <LocationMap {...venue} className="mt-4 aspect-video rounded-[24px] border border-[rgba(20,18,16,0.1)] bg-[#F6F1E9]" />
    </EventBlock>
  );
}

export function EventPriceCard({ price, perTicket, notesHtml, summary }: {
  /** Compact public price, e.g. «от 18 BYN». */
  price: string;
  perTicket: boolean;
  notesHtml?: string;
  summary?: { label: string; price: string };
}) {
  return (
    <EventBlock title="Сколько стоит">
      <div className="overflow-hidden rounded-[24px] border border-[rgba(20,18,16,0.1)]">
        <div className="flex flex-wrap items-baseline gap-2 bg-[#F6F1E9] px-5 py-5">
          <span className="text-[34px] font-semibold leading-tight tracking-[-0.03em]">{renderCurrencyText(price, { iconSize: "digit" })}</span>
          {perTicket && <span className="text-[15.5px] text-[#5C544B]">за билет</span>}
        </div>
        {notesHtml ? (
          <div className="p-2 [&>div]:border-0"><EventPriceNotes html={notesHtml} /></div>
        ) : perTicket ? (
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <span className="text-[16.5px] font-medium">Билет</span>
            <span className="whitespace-nowrap text-[17px] font-semibold">{renderCurrencyText(price, { iconSize: "digit" })}</span>
          </div>
        ) : null}
        {summary && (
          <div className="mx-2 mb-2 flex items-center justify-between gap-3 rounded-[18px] bg-[#FFE8DC] px-4 py-3.5 text-[#A84A22]">
            <span className="text-[15px] font-medium leading-snug">{summary.label}</span>
            <span className="whitespace-nowrap text-[19px] font-semibold">{renderCurrencyText(summary.price, { iconSize: "digit" })}</span>
          </div>
        )}
      </div>
    </EventBlock>
  );
}
