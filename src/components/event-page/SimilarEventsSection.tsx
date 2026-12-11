"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { EventCard } from "@/components/events/EventCard";
import { EVENT_CARD_IMAGE_SIZES, EVENT_CARD_SHELL } from "@/components/events/eventCardLayout";
import { HorizontalCardRow } from "@/features/city-home/components/HorizontalCardRow";
import type { EventPageSimilar } from "@/lib/event/eventPageTypes";

/**
 * Related-event surface: same horizontal carousel + EventCard as city home.
 * Cover CTA / save sit outside the card Link (EventCard contract).
 */
export function SimilarEventsSection({
  items,
  className,
  allHref,
}: {
  items: EventPageSimilar[];
  onPlan?: (id: string) => void;
  className?: string;
  allHref?: string;
}) {
  if (!items.length) return null;

  return (
    <div className={cn("min-w-0", className)}>
      <HorizontalCardRow
        headerTitle={
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className="shrink-0 text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]">
              05 — Похожие события
            </span>
            <span className="h-px flex-1 bg-[rgba(20,18,16,0.10)]" />
          </div>
        }
        navLeading={
          allHref ? (
            <Link
              href={allHref}
              className="shrink-0 text-[14px] text-[#3A332B] underline underline-offset-4 hover:text-[#141210]"
            >
              Все события →
            </Link>
          ) : null
        }
      >
        {items.map((ev) => (
          <div key={ev.id} className={cn(EVENT_CARD_SHELL, "flex flex-col")}>
            <EventCard
              id={ev.id}
              title={ev.title}
              href={ev.href}
              imageUrl={ev.imageUrl}
              imageWidth={ev.imageWidth}
              imageHeight={ev.imageHeight}
              framing="fixed"
              coverRatio="2/3"
              coverFit="contain"
              imageSizes={EVENT_CARD_IMAGE_SIZES}
              categoryLabel={ev.categoryLabel}
              metaLabel={[ev.ageLabel, ev.dateLabel].filter(Boolean).join(" · ") || undefined}
              priceLabel={ev.priceLabel}
              cta={ev.cta ?? null}
              saveMeta={{
                dateISO: ev.dateISO ?? null,
                dateEndISO: ev.dateEndISO ?? null,
                source: "similar-events",
              }}
              className="h-full"
            />
          </div>
        ))}
      </HorizontalCardRow>
    </div>
  );
}
