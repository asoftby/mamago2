"use client";

import { ROW_COVER_CLASS } from "@/components/events/rowCover";
import Link from "next/link";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import { formatCollectionMeta, formatJournalRelativeTime } from "@/lib/journal/journalCardMeta";
import { cn } from "@/lib/utils";
import { JournalBadge } from "./JournalBadge";

const TONES = [
  "from-[#F2C8A7] to-[#E89460]",
  "from-[#CDE3D6] to-[#9CC1AC]",
  "from-[#F6D567] to-[#E8B935]",
  "from-[#E6DBC8] to-[#C9BCA0]",
];

function Cover({ article, tone, className }: { article: CityHomeJournalArticle; tone: number; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br", TONES[tone % TONES.length], className)}>
      {article.coverImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={article.coverImageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </div>
  );
}

/** Мета карточки по типу: статья — время чтения, подборка — «10 мест/событий», новость — дата. */
export function journalCardMeta(article: CityHomeJournalArticle, now?: Date): string {
  if (article.publicationType === "COLLECTION") {
    return formatCollectionMeta(article.collectionItemCount, article.collectionEventCount);
  }
  if (article.publicationType === "BREAKING_NEWS") {
    return article.publishedAt ? formatJournalRelativeTime(article.publishedAt, now) : "";
  }
  return "";
}

/** Breaking News: карточка размером с обложку события; время и заголовок внутри, на затемнении. */
export function JournalNewsCard({ article }: { article: CityHomeJournalArticle }) {
  const relative = article.publishedAt
    ? formatJournalRelativeTime(article.publishedAt).replace(/^(\d+ (?:мин|ч))$/, "$1 назад")
    : null;
  return (
    <Link
      href={article.href}
      data-journal-news-card={article.id}
      className={cn("relative block overflow-hidden rounded-2xl bg-[#F6F1E9] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", ROW_COVER_CLASS)}
    >
      {article.coverImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={article.coverImageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/5" />
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-3">
        {relative ? <span className="text-[11px] leading-snug text-white/80">{relative}</span> : null}
        <h3 className="m-0 line-clamp-3 text-[12.5px] font-semibold leading-tight">{article.title}</h3>
      </span>
    </Link>
  );
}

/** Высокая карточка подборки для карусели: бейдж «ПОДБОРКА · 10» поверх обложки. */
export function JournalCollectionCard({ article, tone = 0 }: { article: CityHomeJournalArticle; tone?: number }) {
  return (
    <Link href={article.href} className="group flex h-full flex-col gap-3">
      <div className="relative">
        <Cover article={article} tone={tone} className="aspect-[3/4] rounded-[18px]" />
        <JournalBadge
          variant="collection"
          detail={article.collectionItemCount > 0 ? String(article.collectionItemCount) : null}
          className="absolute left-3 top-3"
        />
      </div>
      <h3 className="t-card m-0 line-clamp-3 font-heading text-foreground transition-colors group-hover:text-primary">
        {article.title}
      </h3>
      <p className="text-[13px] text-muted-foreground">{journalCardMeta(article)}</p>
    </Link>
  );
}
