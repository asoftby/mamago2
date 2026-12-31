"use client";

import { JournalArticleList } from "@/components/journal/JournalArticleList";
import { useCity } from "@/contexts/CityContext";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import type { CityBlogCategory } from "@/server/article/cityBlogCategories";
import { HomeHeading } from "./HomeHeading";
import { HomeJournalCategoryChips } from "./HomeJournalCategoryChips";
import { SectionArrowLink } from "./SectionArrowLink";

const LIST_ROWS = 5;

/** «Журнал»: the newest article as a big square, the next five as rows. */
export function HomeJournalSection({ articles, categories }: {
  articles: CityHomeJournalArticle[];
  categories: CityBlogCategory[];
}) {
  const { appendCityQuery, citySlug } = useCity();
  const visible = articles.filter(article => !article.isBreakingNews).slice(0, LIST_ROWS + 1);
  if (visible.length === 0) return null;

  return (
    <section aria-label="Журнал" className="mt-11 lg:mt-16">
      <div className="mb-2 flex min-h-10 items-center justify-between gap-3 lg:justify-start">
        <HomeHeading>Журнал</HomeHeading>
        <SectionArrowLink href={appendCityQuery(`/${citySlug}/blog`)} label="Все статьи и обзоры" />
      </div>
      <HomeJournalCategoryChips citySlug={citySlug} categories={categories} />
      <JournalArticleList articles={visible} citySlug={citySlug} source="city-home-journal-card" />
    </section>
  );
}
