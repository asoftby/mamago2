import { SECTION_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import Image from "next/image";
import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Типографика лида: публичная шапка и редактор intro должны совпадать. */
export const ARTICLE_DEK_CLASSNAME =
  "text-[22px] text-muted-foreground leading-relaxed font-serif font-normal [&_em]:italic [&_i]:italic [&_strong]:font-semibold [&_b]:font-semibold [&_p]:m-0 [&_p+p]:mt-3 [&_br]:block [&_br]:mb-[0.65em]";

interface ArticleHeaderProps {
  title: string;
  subtitle?: string;
  /** HTML лида из блока intro (bold/italic/br) — приоритетнее plain subtitle */
  subtitleHtml?: string;
  /** Корневой раздел журнала, напр. «Обзоры и статьи» */
  journalLabel?: string;
  journalHref?: string;
  /** Подраздел / категория, напр. «Подборки» → рендерится как [подборки] */
  category?: string;
  /** Ссылка для [категории] */
  categoryHref?: string;
  readTime?: number; // minutes
  publishedAt?: string | Date;
  editHref?: string;
  heroImage?: {
    src: string;
    alt: string;
    blurDataURL?: string;
  };
}

/** Строка «раздел · рубрика · дата» — одна для статей и Breaking News. */
export function PublicationMetaRow({
  lead,
  leadHref,
  leadClassName,
  category,
  categoryHref,
  date,
  editHref,
}: {
  lead: ReactNode;
  leadHref?: string;
  /** Свой цвет раздела (красный у Breaking News); по умолчанию — основной. */
  leadClassName?: string;
  category?: string | null;
  categoryHref?: string | null;
  date?: string | null;
  editHref?: string;
}) {
  const journalClassName = cn("uppercase tracking-wide text-xs font-medium text-primary transition-colors hover:text-primary/80", leadClassName);
  const categoryClassName = "text-foreground transition-colors hover:text-primary";
  const dot = <span aria-hidden>·</span>;

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mb-5 text-[13px] leading-none text-muted-foreground font-sans">
      {leadHref ? (
        <Link href={leadHref} className={journalClassName}>
          {lead}
        </Link>
      ) : (
        <span className={journalClassName}>{lead}</span>
      )}
      {category ? (
        <>
          {dot}
          {categoryHref ? (
            <Link href={categoryHref} className={categoryClassName}>
              {category}
            </Link>
          ) : (
            <span className={categoryClassName}>{category}</span>
          )}
        </>
      ) : null}
      {date ? (
        <>
          {dot}
          <span className="text-foreground">{date}</span>
        </>
      ) : null}
      {editHref ? (
        // Своя строка: отступ сверху равен отступу до заголовка.
        <span className="mt-4 basis-full">
          <Link
            href={editHref}
            className="font-medium text-foreground underline underline-offset-4 decoration-foreground/45 transition-colors hover:text-primary hover:decoration-primary"
          >
            Редактировать
          </Link>
        </span>
      ) : null}
    </div>
  );
}

export function ArticleHeader({
  title,
  subtitle,
  subtitleHtml,
  journalLabel = "Обзоры и статьи",
  journalHref,
  category,
  categoryHref,
  readTime,
  publishedAt,
  editHref,
  heroImage,
}: ArticleHeaderProps) {
  const formattedDate = (() => {
    if (publishedAt == null || publishedAt === "") return null;
    const d = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
    if (Number.isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d);
  })();

  const showDek = Boolean(subtitleHtml?.trim() || subtitle?.trim());
  const categoryLabel = category?.trim() || null;
  const showMeta =
    Boolean(journalHref || categoryLabel || formattedDate || editHref);

  return (
    <header className="mb-5 md:mb-6">
      {showMeta ? (
        <PublicationMetaRow
          lead={journalLabel}
          leadHref={journalHref}
          category={categoryLabel}
          categoryHref={categoryHref}
          date={formattedDate}
          editHref={editHref}
        />
      ) : null}

      {/* Title */}
      <h1 className={cn(SECTION_TITLE_CLASS, "mb-4")}>
        {title}
      </h1>

      {/* Subtitle / dek */}
      {showDek ? (
        subtitleHtml?.trim() ? (
          <div
            className={cn(ARTICLE_DEK_CLASSNAME)}
            dangerouslySetInnerHTML={{ __html: subtitleHtml }}
          />
        ) : (
          <p className={cn(ARTICLE_DEK_CLASSNAME)}>{subtitle}</p>
        )
      ) : null}

      {/* Hero image */}
      {heroImage && (
        <div className="mt-8 rounded-2xl overflow-hidden aspect-[16/9] relative bg-muted">
          <Image
            src={heroImage.src}
            alt={heroImage.alt}
            fill
            className="object-cover"
            placeholder={heroImage.blurDataURL ? "blur" : "empty"}
            blurDataURL={heroImage.blurDataURL}
            priority
          />
        </div>
      )}
    </header>
  );
}
