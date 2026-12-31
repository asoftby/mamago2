"use client";

import { EventCard } from "@/components/events";
import { ARTICLE_CARD_IMAGE_SIZES, ArticleCardSlot } from "./ArticleCardSlot";
import { useCollectionFitBadge } from "@/components/article/collection/CollectionFitBadgeContext";
import { formatRuShortDayMonthRange } from "@/lib/formatters/date";
import type { ResolvedActivityCard } from "@/lib/article/articleMvpRenderData";

/** Событие в статье и подборке — та же карточка, что на главной. */
export function ArticleEventCard({ card, activityId }: { card: ResolvedActivityCard; activityId: string }) {
  const e = card.event;
  const fitLabel = useCollectionFitBadge();
  const date = e?.startsAt ? formatRuShortDayMonthRange(e.startsAt, null) : null;
  return (
    <ArticleCardSlot>
        {fitLabel ? <p className="!mb-2 text-xs font-semibold text-[#24563F]">{fitLabel}</p> : null}
        <EventCard
          id={activityId}
          title={card.title}
          href={card.href}
          imageUrl={e?.posterUrl ?? null}
          categoryLabel={e?.categoryLabel ?? "Афиша"}
          metaLabel={[e?.ageLabel, date].filter(Boolean).join(" · ") || undefined}
          priceLabel={e?.priceLabel ?? undefined}
          imageSizes={ARTICLE_CARD_IMAGE_SIZES}
          saveMeta={{ dateISO: e?.startsAt ?? null, source: "article-collection-event-plan" }}
        />
    </ArticleCardSlot>
  );
}
