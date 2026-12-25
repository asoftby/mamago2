"use client";

import { useEffect, useState } from "react";
import { orderBreakingNewsBySeen, readSeenBreakingNews } from "@/features/stories/lib/seen";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { HorizontalCardRow } from "@/features/city-home/components/HorizontalCardRow";
import { HomeHeading } from "@/features/city-home/components/HomeHeading";
import { SectionArrowLink } from "@/features/city-home/components/SectionArrowLink";
import { journalTypeFilterHref } from "@/lib/journal/journalCardMeta";
import { JournalNewsCard } from "./JournalCards";

const CARD_SHELL = "shrink-0 snap-start";

/** Прочитанные новости: общее состояние для карточек на главной и в Журнале. */
export function useSeenBreakingNews(): Set<string> {
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    const refresh = () => {
      try { setSeenIds(readSeenBreakingNews(window.localStorage)); }
      catch { setSeenIds(new Set()); }
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("pageshow", refresh); window.removeEventListener("storage", refresh); };
  }, []);
  return seenIds;
}

/** Лента Breaking News с портретными обложками: одна на главную и Журнал. Без новостей блока нет. */
export function BreakingNewsStories({
  news,
  basePath,
  citySlug,
  section,
}: {
  news: CityHomeJournalArticle[];
  /** Путь Журнала: стрелка ведёт на новости этого раздела. */
  basePath: string;
  citySlug?: string;
  section: "home" | "journal";
}) {
  const seenIds = useSeenBreakingNews();
  if (news.length === 0) return null;

  return (
    <section aria-label="Breaking news">
      <HorizontalCardRow
        headerTitle={
          <HomeHeading>Breaking news</HomeHeading>
        }
        navLeading={
          <SectionArrowLink href={journalTypeFilterHref(basePath, "BREAKING_NEWS")} label="Все новости" />
        }
      >
        {orderBreakingNewsBySeen(news, seenIds).map((article, index) => (
          <div key={article.id} className={CARD_SHELL}>
            <AnalyticsCardViewTracker
              entityType="ARTICLE"
              entityId={article.id}
              vertical="CITY"
              citySlug={citySlug}
              meta={{ section, block: "news", position: index }}
            >
              <JournalNewsCard article={article} />
            </AnalyticsCardViewTracker>
          </div>
        ))}
      </HorizontalCardRow>
    </section>
  );
}
