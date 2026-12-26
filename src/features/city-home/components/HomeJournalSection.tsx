"use client";

import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { JournalCard, JournalListRow } from "@/components/content-cards/JournalCard";
import { useCity } from "@/contexts/CityContext";
import { ArticleSaveHeart } from "@/features/save/ArticleSaveHeart";
import { useArticleSaveStatusBatch } from "@/features/save/useArticleSaveStatusBatch";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import type { CityBlogCategory } from "@/server/article/cityBlogCategories";
import { cn } from "@/lib/utils";
import { HomeHeading } from "./HomeHeading";
import { HomeJournalCategoryChips } from "./HomeJournalCategoryChips";
import { SectionArrowLink } from "./SectionArrowLink";

const LIST_ROWS = 5;
const HEART = "h-11 w-11 bg-[rgba(250,247,241,0.9)] backdrop-blur-[6px]";

/** «Журнал»: the newest article as a big square, the next five as rows. */
export function HomeJournalSection({ articles, categories }: {
  articles: CityHomeJournalArticle[];
  categories: CityBlogCategory[];
}) {
  const { appendCityQuery, citySlug } = useCity();
  const visible = articles.filter(article => !article.isBreakingNews).slice(0, LIST_ROWS + 1);
  const saveStatuses = useArticleSaveStatusBatch(visible.map(article => article.id));
  if (visible.length === 0) return null;

  return (
    <section aria-label="Журнал" className="mt-11 lg:mt-16">
      <div className="mb-2 flex min-h-10 items-center justify-between gap-3 lg:justify-start">
        <HomeHeading>Журнал</HomeHeading>
        <SectionArrowLink href={appendCityQuery(`/${citySlug}/blog`)} label="Все статьи и обзоры" />
      </div>
      <HomeJournalCategoryChips citySlug={citySlug} categories={categories} />
      <div role="list" aria-label="Статьи" className="grid gap-x-8 md:grid-cols-2 md:grid-rows-[repeat(4,auto)_1fr]">
        {visible.map((article, index) => (
          <div key={article.id} role="listitem" className={cn("relative min-w-0", index === 0 && "md:row-span-5")}>
            <AnalyticsCardViewTracker entityType="ARTICLE" entityId={article.id} vertical="CITY" citySlug={citySlug}
              meta={{ section: "journal", position: index }}>
              {index === 0 ? (
                <JournalCard href={article.href} title={article.title} imageUrl={article.coverImageUrl}
                  categoryLabel={article.category?.name} tone={index} homeCard />
              ) : (
                <JournalListRow href={article.href} title={article.title} imageUrl={article.coverImageUrl}
                  categoryLabel={article.category?.name} tone={index} />
              )}
            </AnalyticsCardViewTracker>
            {/* Top-right corner of the cover: the big card, or the 120px cover of a row (120 − 44 − 8). */}
            <div className={cn("absolute z-10", index === 0 ? "right-3 top-3" : "left-[68px] top-6")}>
              <ArticleSaveHeart articleId={article.id} articleTitle={article.title} coverImageUrl={article.coverImageUrl}
                initialStatus={saveStatuses[article.id]} skipOwnFetch source="city-home-journal-card"
                className={HEART} iconClassName="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
