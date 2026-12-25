"use client";

import Link from "next/link";
import { useState } from "react";
import { EventRow } from "@/components/events/EventRow";
import type { EventPageSimilar } from "@/lib/event/eventPageTypes";
import { EventBlock } from "./EventBlock";

const FIRST_PAGE = 5;
const MORE_CLASS = "mt-2.5 flex h-[54px] w-full items-center justify-center rounded-full bg-[#F6F1E9] text-[17px] font-semibold text-[#141210] hover:bg-[#ECE6DD]";

export function SimilarEventsList({ items, allHref }: { items: EventPageSimilar[]; allHref: string }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <EventBlock title="Похожие события">
      <ul>
        {items.slice(0, all ? items.length : FIRST_PAGE).map((event) => (
          <li key={event.id}>
            <EventRow
              id={event.id}
              title={event.title}
              href={event.href}
              imageUrl={event.imageUrl}
              categoryLabel={[event.categoryLabel, event.ageLabel].filter(Boolean).join(", ")}
              metaLabel={event.dateLabel ?? undefined}
              priceLabel={event.priceLabel ?? undefined}
              cta={event.cta}
              saveMeta={{ dateISO: event.dateISO ?? null, dateEndISO: event.dateEndISO ?? null, source: "similar-events" }}
            />
          </li>
        ))}
      </ul>
      {!all && items.length > FIRST_PAGE ? (
        <button type="button" onClick={() => setAll(true)} className={MORE_CLASS}>Показать ещё</button>
      ) : (
        <Link href={allHref} className={MORE_CLASS}>Все события</Link>
      )}
    </EventBlock>
  );
}
