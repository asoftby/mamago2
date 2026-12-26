"use client";

import Link from "next/link";
import { Archive, ArrowLeft } from "lucide-react";
import { orderBreakingNewsBySeen } from "@/features/stories/lib/seen";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { useArticleSaveStatusBatch } from "@/features/save/useArticleSaveStatusBatch";
import {
  JOURNAL_TYPE_FILTER_TITLE,
  journalTypeFilterHref,
  type JournalTypeFilter,
} from "@/lib/journal/journalCardMeta";
import { JournalMainCard, JournalNewsCard } from "./JournalCards";
import { JournalFeedCards } from "./JournalFeedCards";
import { BreakingNewsStories, useSeenBreakingNews } from "./BreakingNewsStories";

/**
 * Страница журнала: H1 + подзаголовок → «Breaking News» → «Главное»
 * → «Свежие материалы» (статьи и подборки вместе). Чипы рубрик — в layout.
 */
export function JournalPageView({
  title,
  subtitle,
  main,
  news,
  feed,
  typeFilter,
  newsArchive = false,
  basePath,
  citySlug,
  intro,
}: {
  title: string;
  subtitle: string;
  main: CityHomeJournalArticle | null;
  news: CityHomeJournalArticle[];
  feed: CityHomeJournalArticle[];
  typeFilter: JournalTypeFilter | null;
  newsArchive?: boolean;  /** Путь страницы (с query рубрики/темы, без type/page): «Все →» и «Смотреть все →» добавляют `?type=`. */
  basePath: string;
  citySlug?: string;
  /** Доп. контент под заголовком (подрубрики/темы на странице рубрики). */
  intro?: React.ReactNode;
}) {
  const typeHref = (type: JournalTypeFilter) => journalTypeFilterHref(basePath, type);
  const resetHref = basePath;
  const saveStatuses = useArticleSaveStatusBatch([...(main ? [main.id] : []), ...feed.map((a) => a.id)]);
  const seenNewsIds = useSeenBreakingNews();
  const displayedNews = typeFilter === "BREAKING_NEWS" && !newsArchive ? orderBreakingNewsBySeen(feed, seenNewsIds) : feed;
  // На телефоне в городе заголовок «Журнал» и чипы стоят в layout.
  const compact = Boolean(citySlug) && !typeFilter;
  const empty = !main && news.length === 0 && feed.length === 0;

  return (
    <div className="site-wrap space-y-10 px-4 pb-16 pt-6 max-md:space-y-4 max-md:px-6 max-md:pt-3 md:space-y-14 md:px-7 md:pt-10">
      <header className={`space-y-3 ${compact && !intro ? "max-md:sr-only" : ""}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? "max-md:sr-only" : ""}`}>
          <h1 className={`m-0 font-heading text-[34px] leading-[.98] tracking-[-0.03em] sm:text-[40px] ${newsArchive ? "text-muted-foreground" : ""}`}>
            {typeFilter === "BREAKING_NEWS" ? (newsArchive ? "Архив Breaking News" : "Breaking News") : typeFilter ? JOURNAL_TYPE_FILTER_TITLE[typeFilter] : title}
          </h1>
          {typeFilter === "BREAKING_NEWS" && newsArchive && (
            <Link href={typeHref("BREAKING_NEWS")} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Актуальные
            </Link>
          )}
        </div>
        {typeFilter !== "BREAKING_NEWS" && (
          <p className={`max-w-3xl text-[16px] leading-relaxed text-muted-foreground sm:text-[17px] ${compact ? "max-md:sr-only" : ""}`}>
            {typeFilter ? (
              <Link href={resetHref} className="inline-flex min-h-11 items-center font-semibold text-brand-ink hover:underline">
                ← Все материалы
              </Link>
            ) : subtitle}
          </p>
        )}
        {intro}
      </header>

      <BreakingNewsStories news={news} basePath={basePath} citySlug={citySlug} section="journal" />

      {main ? (
        <section aria-label="Главное">
          <AnalyticsCardViewTracker
            entityType="ARTICLE"
            entityId={main.id}
            vertical="CITY"
            citySlug={citySlug}
            meta={{ section: "journal", block: "main", position: 0 }}
          >
            <JournalMainCard article={main} saveStatus={saveStatuses[main.id]} />
          </AnalyticsCardViewTracker>
        </section>
      ) : null}

      {typeFilter === "BREAKING_NEWS" ? (
        <section aria-label={newsArchive ? "Архив Breaking News" : "Актуальные Breaking News"}>
          {displayedNews.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {displayedNews.map((article, index) => (
                <AnalyticsCardViewTracker key={article.id} entityType="ARTICLE" entityId={article.id} vertical="CITY" citySlug={citySlug} meta={{ section: "journal", block: newsArchive ? "news-archive" : "news-current", position: index }}>
                  <JournalNewsCard article={article} />
                </AnalyticsCardViewTracker>
              ))}
            </div>
          ) : (
            <p className="py-8 text-sm text-muted-foreground">
              {newsArchive ? "В архиве пока нет материалов." : "Сейчас нет актуальных Breaking News."}
            </p>
          )}
          {!newsArchive && (
            <div className="mt-8 flex justify-center">
              <Link href={`${typeHref("BREAKING_NEWS")}&archive=1`} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                <Archive aria-hidden="true" className="h-4 w-4" />
                Архив Breaking News
              </Link>
            </div>
          )}
        </section>
      ) : null}

      {typeFilter !== "BREAKING_NEWS" && feed.length > 0 ? (
        <section aria-labelledby="journal-feed-title" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 max-md:sr-only">
            <h2 id="journal-feed-title" className="m-0 font-heading text-[24px] leading-tight tracking-[-0.02em] sm:text-[28px]">
              {typeFilter ? "Все материалы" : "Свежие материалы"}
            </h2>
            {!typeFilter && (
              <Link
                href={typeHref("ARTICLE")}
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold text-brand-ink hover:underline max-md:hidden"
              >
                Все статьи и обзоры →
              </Link>
            )}
          </div>
          <JournalFeedCards
            articles={feed}
            saveStatuses={saveStatuses}
            citySlug={citySlug}
            blogHref={basePath}
            typeFilter={typeFilter}
          />
        </section>
      ) : null}

      {empty && typeFilter !== "BREAKING_NEWS" ? (
        <div className="py-12">
          <p className="text-sm text-muted-foreground">Здесь пока нет материалов.</p>
          {typeFilter ? (
            <Link href={resetHref} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90">
              Все материалы
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
