"use client";

import { SECTION_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Archive, ArrowLeft } from "@/components/icons/solar";
import { orderBreakingNewsBySeen } from "@/features/stories/lib/seen";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import {
  journalHeading,
  journalTypeFilterHref,
  type JournalTypeFilter,
} from "@/lib/journal/journalCardMeta";
import { JournalArticleList } from "./JournalArticleList";
import { BreakingNewsStories, useSeenBreakingNews } from "./BreakingNewsStories";

/**
 * Страница журнала: H1 + подзаголовок → «Breaking News» → лента, как на главной
 * (первой идёт «Главное»). Чипы рубрик — в layout.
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
  section = false,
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
  /** Страница рубрики: статьи только списком. */
  section?: boolean;
}) {
  const typeHref = (type: JournalTypeFilter) => journalTypeFilterHref(basePath, type);
  const resetHref = basePath;
  // «Главное» — первая, крупная статья той же ленты.
  const articles = main ? [main, ...feed.filter((article) => article.id !== main.id)] : feed;
  const seenNewsIds = useSeenBreakingNews();
  const displayedNews = typeFilter === "BREAKING_NEWS" && !newsArchive ? orderBreakingNewsBySeen(feed, seenNewsIds) : feed;
  // На телефоне в городе заголовок раздела и чипы стоят в layout.
  const titleInLayout = Boolean(citySlug);
  // Под заголовком нечего показывать: ни тем, ни ссылки назад.
  const emptyHeader = titleInLayout && !intro && (!typeFilter || (typeFilter === "BREAKING_NEWS" && !newsArchive));
  const empty = !main && news.length === 0 && feed.length === 0;

  return (
    <div className="site-wrap space-y-10 px-4 pb-16 pt-6 max-md:space-y-4 max-md:px-6 max-md:pt-3 md:space-y-14 md:px-7 md:pt-10">
      <header className={`space-y-3 ${emptyHeader ? "max-md:sr-only" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className={cn(SECTION_TITLE_CLASS, newsArchive && "text-muted-foreground", titleInLayout && "max-md:sr-only")}>
            {journalHeading(typeFilter, newsArchive, title)}
          </h1>
          {typeFilter === "BREAKING_NEWS" && newsArchive && (
            <Link href={typeHref("BREAKING_NEWS")} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Актуальные
            </Link>
          )}
        </div>
        {typeFilter !== "BREAKING_NEWS" && (
          <p className={`max-w-3xl text-[16px] leading-relaxed text-muted-foreground sm:text-[17px] ${titleInLayout && !typeFilter ? "max-md:sr-only" : ""}`}>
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

      {typeFilter === "BREAKING_NEWS" ? (
        <section aria-label={newsArchive ? "Архив Breaking News" : "Актуальные Breaking News"}>
          {displayedNews.length > 0 ? (
            // A journal section like any other: the same article rows.
            <JournalArticleList lead={false} articles={displayedNews} citySlug={citySlug} section={newsArchive ? "journal-news-archive" : "journal-news"} />
          ) : (
            <p className="py-8 text-sm text-muted-foreground">
              {newsArchive ? "В архиве пока нет материалов." : "Свежих новостей пока нет."}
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

      {typeFilter !== "BREAKING_NEWS" && articles.length > 0 ? (
        <section aria-label={typeFilter ? "Все материалы" : "Свежие материалы"}>
          <JournalArticleList lead={!section && !typeFilter} articles={articles} citySlug={citySlug} />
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
