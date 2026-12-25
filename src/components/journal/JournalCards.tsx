"use client";

import { ROW_COVER_CLASS } from "@/components/events/rowCover";
import Link from "next/link";
import type { CityHomeJournalArticle } from "@/server/article/listCityHomeArticles";
import { ArticleSaveHeart, type ArticleSaveStatus } from "@/features/save/ArticleSaveHeart";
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

function SaveOverlay({ article, saveStatus, source }: { article: CityHomeJournalArticle; saveStatus?: ArticleSaveStatus; source: string }) {
  return (
    <div className="pointer-events-auto absolute right-3 top-3 z-10">
      <ArticleSaveHeart
        articleId={article.id}
        articleTitle={article.title}
        coverImageUrl={article.coverImageUrl}
        initialStatus={saveStatus}
        skipOwnFetch
        source={source}
        className="h-11 w-11 bg-white/90 shadow-sm backdrop-blur-[4px] sm:h-9 sm:w-9"
        iconClassName="h-5 w-5 sm:h-4 sm:w-4"
      />
    </div>
  );
}

/** «Главное»: одна большая карточка с бейджем «★ Главное» поверх обложки. */
export function JournalMainCard({ article, saveStatus }: { article: CityHomeJournalArticle; saveStatus?: ArticleSaveStatus }) {
  return (
    <div className="relative">
      <Link href={article.href} className="group grid grid-cols-1 gap-4 max-md:gap-3 md:grid-cols-2 md:items-center md:gap-12">
        <div className="relative">
          <Cover article={article} tone={0} className="aspect-[4/3] rounded-[18px] max-md:aspect-square max-md:rounded-[24px] md:aspect-[5/4]" />
          <JournalBadge variant="main" className="absolute left-3 top-3 max-md:hidden" />
        </div>
        <div className="flex flex-col gap-3 max-md:gap-1.5">
          <p className="text-[16px] leading-[1.4] text-[#5C544B] md:hidden">{journalLabel(article)}</p>
          <span className="max-md:hidden"><JournalCategory article={article} /></span>
          <h2 className="m-0 font-heading text-[26px] leading-[1.1] tracking-[-0.025em] transition-colors group-hover:text-primary max-md:text-[20px] max-md:font-semibold max-md:leading-[1.22] md:text-[36px]">
            {article.title}
          </h2>
          <p className="text-[13px] text-muted-foreground max-md:hidden">
            {[article.geographyLabel, journalCardMeta(article)].filter(Boolean).join(" · ")}
          </p>
        </div>
      </Link>
      <div className="pointer-events-none absolute inset-0 grid grid-cols-1 max-md:hidden md:grid-cols-2 md:gap-12">
        <div className="relative aspect-[4/3] md:aspect-[5/4]">
          <SaveOverlay article={article} saveStatus={saveStatus} source="journal-main" />
        </div>
      </div>
    </div>
  );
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
      <h3 className="m-0 line-clamp-3 font-heading text-[19px] leading-[1.15] tracking-[-0.015em] text-foreground transition-colors group-hover:text-primary">
        {article.title}
      </h3>
      <p className="text-[13px] text-muted-foreground">{journalCardMeta(article)}</p>
    </Link>
  );
}

/** Рубрика карточки; без неё — тип материала. */
function journalLabel(article: CityHomeJournalArticle): string {
  return article.category?.name?.trim()
    || (article.publicationType === "COLLECTION" ? "Подборка" : article.publicationType === "BREAKING_NEWS" ? "Новость" : "Журнал");
}

export function JournalCategory({ article, typeHref }: {
  article: CityHomeJournalArticle;
  typeHref?: string | null;
}) {
  const collection = article.publicationType === "COLLECTION";
  const news = article.publicationType === "BREAKING_NEWS";
  const label = journalLabel(article);
  const matchesType = (collection && /^подборк[аи]$/i.test(label)) || (news && /^новост[ьи]$/i.test(label));
  const style = "block truncate font-mono text-[10px] font-medium uppercase leading-5 tracking-[0.14em] text-[rgba(20,18,16,0.55)]";
  // A 20px line plus the 16px above and 8px below fills a 44px target without moving the title.
  return typeHref && matchesType ? (
    <Link href={typeHref} className={cn(style, "w-fit max-w-full min-h-11 -mt-4 -mb-2 pt-4 pb-2 hover:underline focus-visible:ring-2")}
      aria-label={news ? "Все новости" : "Все подборки mamaGo"}>
      {label}
    </Link>
  ) : <span className={style}>{label}</span>;
}

export function JournalFeedRow({
  article,
  index,
  saveStatus,
  typeHref,
}: {
  article: CityHomeJournalArticle;
  index: number;
  saveStatus?: ArticleSaveStatus;
  typeHref?: string | null;
}) {
  return (
    <div className="group relative grid grid-cols-[96px_1fr] items-center gap-4 border-t border-border py-4 sm:grid-cols-[180px_1fr] sm:gap-8 sm:py-6">
      <Link href={article.href} tabIndex={-1} aria-hidden className="block">
        <Cover article={article} tone={index} className="aspect-square rounded-xl sm:aspect-[4/3] sm:rounded-2xl" />
      </Link>
      <div className="flex min-w-0 flex-col gap-2 pr-12 sm:pr-14">
        <JournalCategory article={article} typeHref={typeHref} />
        <Link href={article.href} className="min-h-11">
          <h3 className="m-0 line-clamp-2 text-[19px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#141210] transition-colors duration-150 group-hover:text-[#C24E22]">
            {article.title}
          </h3>
        </Link>
      </div>
      <div className="absolute right-0 top-1/2 -translate-y-1/2">
        <ArticleSaveHeart
          articleId={article.id}
          articleTitle={article.title}
          coverImageUrl={article.coverImageUrl}
          initialStatus={saveStatus}
          skipOwnFetch
          source="journal-feed-row"
          className="h-11 w-11 bg-transparent"
          iconClassName="h-5 w-5"
        />
      </div>
    </div>
  );
}

/** Строка ленты на телефоне: квадратная обложка, заголовок и рубрика. */
export function JournalListRow({ article, index }: { article: CityHomeJournalArticle; index: number }) {
  return (
    <Link href={article.href} className="flex items-center gap-3.5 py-2.5">
      <Cover article={article} tone={index} className="h-[76px] w-[76px] shrink-0 rounded-[14px]" />
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="text-[16px] leading-[1.4] text-[#5C544B]">{journalLabel(article)}</span>
        <h3 className="m-0 line-clamp-3 text-[17px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#141210]">{article.title}</h3>
      </span>
    </Link>
  );
}

/**
 * Десктопная лента «Свежие материалы» (≥ lg): четыре колонки, обложка сверху.
 */
export function JournalFeedGridCard({
  article,
  index,
  saveStatus,
  typeHref,
}: {
  article: CityHomeJournalArticle;
  index: number;
  saveStatus?: ArticleSaveStatus;
  typeHref?: string | null;
}) {
  return (
    <article className="group min-w-0">
      <div className="relative">
        <Link href={article.href} tabIndex={-1} aria-hidden className="block">
          <Cover article={article} tone={index} className="aspect-[4/3] rounded-2xl" />
        </Link>
        <SaveOverlay article={article} saveStatus={saveStatus} source="journal-feed-grid" />
      </div>
      <div className="mt-4 flex min-w-0 flex-col gap-2">
        <JournalCategory article={article} typeHref={typeHref} />
        <Link href={article.href} className="min-h-11">
          <h3 className="m-0 line-clamp-2 text-[19px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#141210] transition-colors duration-150 group-hover:text-[#C24E22]">
            {article.title}
          </h3>
        </Link>
      </div>
    </article>
  );
}
