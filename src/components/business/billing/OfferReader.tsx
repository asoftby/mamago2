"use client";

import { useCallback, useState } from "react";
import { SUBMIT } from "@/components/business/shared/modalFields";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";

export type CabinetOffer = { offer: string; offerDate: string; title: string; html: string; accepted: boolean };

const TEXT = "text-[15px] leading-relaxed text-[#141210] [&_h2]:mt-5 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_p]:mt-2 [&_ol]:mt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline";

/** The offer text. «Принять» wakes up once the end of the text has been on screen. */
export function OfferReader({ offer, open, onOpenChange, onAccept }: {
  offer: CabinetOffer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Omitted once accepted: the window is then only for reading. */
  onAccept?: () => void;
}) {
  const [read, setRead] = useState(false);
  const watchEnd = useCallback((end: HTMLDivElement | null) => {
    if (!end) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setRead(true); });
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange} a11yTitle={offer.title} title="Оферта" heightMode="tall"
      dialogContentClassName="sm:max-w-md bg-[#FBF8F4]" sheetContentClassName="bg-[#FBF8F4]" bodyClassName="p-0"
      footer={onAccept && (
        <div className="bg-[#FBF8F4] px-4 py-3">
          <button type="button" disabled={!read} onClick={onAccept} className={SUBMIT}>Принять оферту</button>
          {!read && <p className="mt-2 text-center text-[13px] text-[#6F675F]">Долистайте до конца</p>}
        </div>
      )}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4">
        <p className="text-[18px] font-semibold leading-snug text-[#141210]">{offer.title}</p>
        <p className="text-[13px] text-[#6F675F]">Редакция от {offer.offerDate}</p>
        <div className={TEXT} dangerouslySetInnerHTML={{ __html: offer.html }} />
        <div ref={watchEnd} className="h-px" />
      </div>
    </ResponsiveOverlay>
  );
}
