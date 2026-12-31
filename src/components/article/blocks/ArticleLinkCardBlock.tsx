"use client";

import { JournalCard } from "@/components/content-cards/JournalCard";
import { ArticleSaveHeart } from "@/features/save/ArticleSaveHeart";
import { ArticleCardSlot } from "./ArticleCardSlot";

/** Статья или маршрут внутри публикации — та же карточка, что в журнале на главной. */
export function ArticleLinkCardBlock({ type, id, title, href, image, categoryLabel }: {
  type: "ROUTE" | "ARTICLE";
  id: string;
  title: string;
  href: string;
  image?: string;
  categoryLabel?: string;
}) {
  return (
    <ArticleCardSlot>
      <JournalCard href={href} title={title} imageUrl={image} homeCard
        categoryLabel={categoryLabel ?? (type === "ROUTE" ? "Маршрут" : "Журнал")} />
      {type === "ARTICLE" ? (
        <div className="absolute right-3 top-3 z-10">
          <ArticleSaveHeart articleId={id} articleTitle={title} coverImageUrl={image ?? null} source="article-link-card"
            className="h-11 w-11 bg-[rgba(250,247,241,0.9)] backdrop-blur-[6px]" iconClassName="h-5 w-5" />
        </div>
      ) : null}
    </ArticleCardSlot>
  );
}
