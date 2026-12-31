"use client";

import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { JournalCard, JournalListRow } from "@/components/content-cards/JournalCard";
import { ArticleSaveHeart, type ArticleSaveStatus } from "@/features/save/ArticleSaveHeart";
import { useArticleSaveStatusBatch } from "@/features/save/useArticleSaveStatusBatch";
import { journalLabel } from "@/lib/journal/journalCardMeta";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import { cn } from "@/lib/utils";

const HEART = "h-11 w-11 bg-[rgba(250,247,241,0.9)] backdrop-blur-[6px]";

/** Лента статей — одна везде. Крупная первая только на главной и во «Всё», в разделах — строками. */
export function JournalArticleList({ articles, citySlug, section = "journal", source = "journal-card", lead = true }: {
  articles: CityHomeJournalArticle[];
  citySlug?: string;
  /** Откуда показ и сохранение — для аналитики. */
  section?: string;
  source?: string;
  /** Первая статья крупным квадратом. */
  lead?: boolean;
}) {
  const saveStatuses: Record<string, ArticleSaveStatus> = useArticleSaveStatusBatch(articles.map(article => article.id));
  return (
    <div role="list" aria-label="Статьи" className={cn("grid gap-x-8 md:grid-cols-2", lead && "md:grid-rows-[repeat(4,auto)_1fr]")}>
      {articles.map((article, index) => {
        const big = lead && index === 0;
        return (
        <div key={article.id} role="listitem" className={cn("relative min-w-0", big && "max-md:pb-4 md:row-span-5")}>
          <AnalyticsCardViewTracker entityType="ARTICLE" entityId={article.id} vertical="CITY" citySlug={citySlug}
            meta={{ section, position: index }}>
            {big ? (
              <JournalCard href={article.href} title={article.title} imageUrl={article.coverImageUrl}
                categoryLabel={journalLabel(article)} tone={index} homeCard />
            ) : (
              <JournalListRow href={article.href} title={article.title} imageUrl={article.coverImageUrl}
                categoryLabel={journalLabel(article)} tone={index} />
            )}
          </AnalyticsCardViewTracker>
          {/* Top-right corner of the cover: the big card, or the 120px cover of a row (120 − 44 − 8). */}
          <div className={cn("absolute z-10", big ? "right-3 top-3" : "left-[68px] top-6")}>
            <ArticleSaveHeart articleId={article.id} articleTitle={article.title} coverImageUrl={article.coverImageUrl}
              initialStatus={saveStatuses[article.id]} skipOwnFetch source={source}
              className={HEART} iconClassName="h-5 w-5" />
          </div>
        </div>
        );
      })}
    </div>
  );
}
