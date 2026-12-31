import { BLOCK_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import { responsiveMediaImg } from "@/lib/media/responsiveMediaImg";
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ArticleHeader } from "@/components/article/ArticleHeader";
import { ArticleContent } from "@/components/article/ArticleContent";
import { ArticleActivityCard } from "@/components/article/ArticleActivityCard";
import { CollectionPersonalList } from "@/components/article/collection/CollectionPersonalList";
import { ArticleDynamicAfishaBlock } from "@/components/article/blocks/ArticleDynamicAfishaBlock";
import { collectionDuplicateHeadingIds } from "@/lib/article/collectionDuplicateHeadings";
import { collectionContiguousCardRuns, firstRenderableCollectionBodyBlockIndex } from "@/lib/article/collectionCardRuns";
import { ArticleEmbedBlock } from "@/components/article/blocks/ArticleEmbedBlock";
import { ArticleCalloutBlock } from "@/components/article/blocks/ArticleCalloutBlock";
import {
  deriveArticleLeadHtml,
  deriveArticleLeadPlainText,
  type ArticleBlockMvp,
} from "@/lib/publications/articleMvp";
import type { ArticleMvpResolvedBlock } from "@/lib/article/articleMvpRenderData";
import {
  articleHeadingAnchorId,
  buildArticleTocBranches,
  extractHeadingEntriesFromArticleBlocks,
  shouldShowArticleToc,
} from "@/lib/article/articleHeadingAnchors";
import { ArticleInlineToc } from "@/components/article/mvp/ArticleInlineToc";
import { ArticleReadingScrollPadding } from "@/components/article/mvp/ArticleReadingScrollPadding";
import { articleBlockHtmlForEditor, articleBlockHtmlForPublic } from "@/lib/article/articleBlockHtml";
import { ArticleGallery } from "@/components/article/mvp/ArticleGallery";
import { PublicationTagLinks } from "@/components/article/PublicationTagLinks";
import { PublicationDiscussions, PublicationDiscussionsLink } from "@/features/discussions/PublicationDiscussions";
import { getCityHomeHref } from "@/lib/header/getCityHomeHref";
import { parseArticleEmbed } from "@/lib/article/articleEmbedSanitize";
import { ArticleInfoCard } from "@/components/article/blocks/ArticleStructuredInfoBlocks";
import { groupArticleInfoBlocks } from "@/lib/article/articleInfoBlockGrouping";
import {
  ArticlePerformanceArticleTracker,
  ArticlePerformanceProvider,
  ArticlePerformanceScope,
} from "@/components/article/analytics/ArticlePerformanceAnalytics";
import type { ArticlePerformanceBlockDescriptor } from "@/lib/article/articlePerformanceAnalytics";
import { ArticleBreadcrumbs } from "@/components/article/ArticleBreadcrumbs";
import { ArticleAuthorActionsBar, type ArticleAuthor } from "@/components/article/ArticleAuthorActionsBar";
import {
  structuredBlockRenders,
  structuredDescriptor,
  type StructuredResolvedBlock,
} from "@/lib/article/articleStructuredBlockAnalytics";

function activityDescriptor(
  block: Extract<ArticleMvpResolvedBlock, { type: "activityCard" }>,
  title?: string | null,
): ArticlePerformanceBlockDescriptor {
  return {
    blockId: block.id,
    blockType: "activityCard",
    subjectId: `catalog:${block.entityType}:${block.entityId}`,
    subjectTitle: title?.trim() || `${block.entityType} ${block.entityId.slice(0, 8)}`,
    subjectSource: "CATALOG",
    catalogEntityType: block.entityType,
    catalogEntityId: block.entityId,
  };
}

const ARTICLE_IMAGE_SIZES = "(max-width: 767px) 100vw, 768px";

export function ArticleMvpView({
  title,
  subtitle,
  publicationType,
  excerpt,
  publishedAt,
  blocks,
  tags = [],
  editHref,
  draftWatermark,
  categoryLabel,
  categoryHref,
  citySlug,
  readingScrollPaddingExtraRem,
  continuousVariant = "standalone",
  articleAriaLabel,
  journalFooterHref,
  articleId,
  articleHref,
  coverImageUrl,
  coverCaption,
  author,
  optimizeImages = false,
}: {
  title: string;
  subtitle: string | null;
  publicationType?: "ARTICLE" | "COLLECTION" | "BREAKING_NEWS";
  excerpt: string | null;
  publishedAt: Date | null | string;
  blocks: ArticleMvpResolvedBlock[];
  tags?: Array<{ slug: string; title: string }>;
  editHref?: string;
  draftWatermark?: boolean;
  categoryLabel?: string | null;
  categoryHref?: string | null;
  citySlug?: string | null;
  readingScrollPaddingExtraRem?: number;
  continuousVariant?: "standalone" | "first" | "continuation";
  articleAriaLabel?: string;
  journalFooterHref?: string;
  articleId?: string;
  articleHref?: string;
  coverImageUrl?: string | null;
  coverCaption?: string | null;
  author?: ArticleAuthor;
  /** Published pages only: draft media is private and the image optimizer sends no cookies. */
  optimizeImages?: boolean;
}) {
  const isBreakingNews = publicationType === "BREAKING_NEWS";
  const duplicateHeadingIds = publicationType === "COLLECTION" ? collectionDuplicateHeadingIds(blocks) : new Set<string>();
  const headingEntries = extractHeadingEntriesFromArticleBlocks(blocks.filter((block) => !duplicateHeadingIds.has(block.id)) as ArticleBlockMvp[]);
  const showToc = shouldShowArticleToc(headingEntries);
  const tocBranches = showToc ? buildArticleTocBranches(headingEntries) : [];

  const renderActivityCard = (block: Extract<ArticleMvpResolvedBlock, { type: "activityCard" }>): ReactNode => {
          const c = block.card;
          if (!c) return null;
          const cardTitle = "title" in c ? c.title : null;
          return (
            <ArticlePerformanceScope blocks={[activityDescriptor(block, cardTitle)]} mode="card">
              <ArticleActivityCard block={block} />
            </ArticlePerformanceScope>
          );
  };

  // Keep the author's section headings, descriptions and cards in their authored order.
  // Personalisation may reorder only a contiguous run of cards, never cards across sections.
  const collectionRuns = publicationType === "COLLECTION" ? collectionContiguousCardRuns(blocks) : [];
  const collectionRunIds = new Set(
    publicationType === "COLLECTION"
      ? blocks.filter((b) => b.type === "activityCard").map((b) => b.id)
      : [],
  );
  const collectionRunItemsByStartId = new Map(
    collectionRuns.map((run) => {
      const items = run.map((b) => {
        const c = b.card;
        const age =
          c && c.kind === "offer-embed"
            ? { ageMinMonths: c.ageMinMonths ?? null, ageMaxMonths: c.ageMaxMonths ?? null }
            : c && c.kind === "basic" && c.event
              ? { ageMinMonths: c.event.ageMinMonths, ageMaxMonths: c.event.ageMaxMonths }
              : { ageMinMonths: null, ageMaxMonths: null };
        return { id: b.id, title: c && "title" in c ? c.title : "", ...age, node: renderActivityCard(b) };
      });
      return [run[0].id, items] as const;
    }),
  );

  // Collection cards can be hidden when unpublished or de-duplicated.
  // Anchor the TOC to the first block that will actually render.
  const firstBodyBlockIndex = publicationType === "COLLECTION"
    ? firstRenderableCollectionBodyBlockIndex(blocks, duplicateHeadingIds, new Set(collectionRunItemsByStartId.keys()))
    : blocks.findIndex((b) => b.type !== "intro" && !duplicateHeadingIds.has(b.id));

  const subtitleTrim = (isBreakingNews ? "" : subtitle?.trim()) || "";
  const leadHtml = !isBreakingNews ? deriveArticleLeadHtml({ blocks: blocks as ArticleBlockMvp[] }) : null;
  const leadPlain = deriveArticleLeadPlainText({ blocks: blocks as ArticleBlockMvp[] }) || "";
  const excerptTrim = excerpt?.trim() || "";
  const cityHomeHref = getCityHomeHref(citySlug);
  const journalHref = citySlug?.trim() ? `/${citySlug.trim()}/blog` : "/blog";
  const headerDekHtml = !subtitleTrim ? leadHtml : null;
  const headerDekPlain = subtitleTrim || (!headerDekHtml ? excerptTrim || leadPlain : "") || "";
  const isContinuation = continuousVariant === "continuation";
  const showJournalFooter = continuousVariant === "standalone";
  const footerHref = journalFooterHref?.trim() || journalHref;

  return (
    <div className={cn(continuousVariant === "standalone" && "min-h-screen bg-white")}>
      <article
        className={cn(
          "max-w-3xl mx-auto px-4 sm:px-6 scroll-smooth",
          isContinuation ? "pt-2 md:pt-4 pb-6 md:pb-10" : "pt-3 pb-10 md:py-16",
        )}
        aria-label={articleAriaLabel?.trim() || title}
      >
        <ArticleReadingScrollPadding extraTopRem={readingScrollPaddingExtraRem ?? 0} />
        {draftWatermark ? (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            Черновик / предпросмотр — так видят только редакторы
          </div>
        ) : null}
        <ArticleBreadcrumbs
          title={title}
          homeHref={cityHomeHref}
          journalHref={journalHref}
          className="mb-6 hidden lg:block"
        />
        <ArticleHeader
          title={title}
          subtitle={headerDekPlain || undefined}
          subtitleHtml={headerDekHtml || undefined}
          journalLabel="Обзоры и статьи"
          journalHref={journalHref}
          category={categoryLabel?.trim() || undefined}
          categoryHref={categoryLabel?.trim() ? categoryHref?.trim() || journalHref : undefined}
          readTime={5}
          publishedAt={publishedAt ?? undefined}
          editHref={editHref}
        />
        {articleId ? (
          <PublicationDiscussionsLink articleId={articleId} primary={!isContinuation} className="-mt-1 mb-5" />
        ) : null}

        {coverImageUrl && (
          <figure className="mb-4 md:mb-3">
            <img {...responsiveMediaImg(coverImageUrl, ARTICLE_IMAGE_SIZES, optimizeImages)} fetchPriority="high" alt={title} className="aspect-[4/3] w-full rounded-2xl object-cover sm:aspect-[16/10]" />
            {coverCaption?.trim() && (
              <figcaption className="mt-2 text-sm text-muted-foreground">{coverCaption.trim()}</figcaption>
            )}
          </figure>
        )}

        <ArticleAuthorActionsBar
          author={author ?? null}
          articleId={articleId}
          title={title}
          href={articleHref}
          coverImageUrl={coverImageUrl}
          source={`article-detail-${continuousVariant}`}
          citySlug={citySlug}
          // Отступы вокруг автора равны: сверху лид (mb-5/6), снизу столько же и начало текста без своего отступа.
          className="mb-5 py-2 md:mb-6 md:py-3 [&~.article-body>*:first-child]:!mt-0"
        />

        <ArticlePerformanceProvider articleId={articleId}>
          <ArticlePerformanceArticleTracker />
          <ArticleContent>
            {groupArticleInfoBlocks(blocks).map((group) => {
              const tocBeforeBody = showToc && group.index === firstBodyBlockIndex
                ? <ArticleInlineToc branches={tocBranches} />
                : null;

              if (group.kind === "info") {
                const contactsBlock = group.blocks.find(
                  (b): b is Extract<ArticleMvpResolvedBlock, { type: "contacts" }> => b.type === "contacts",
                );
                const priceBlock = group.blocks.find(
                  (b): b is Extract<ArticleMvpResolvedBlock, { type: "price" }> => b.type === "price",
                );
                const hoursBlock = group.blocks.find(
                  (b): b is Extract<ArticleMvpResolvedBlock, { type: "openingHours" }> => b.type === "openingHours",
                );
                const analyticsBlocks = group.blocks
                  .filter((b): b is StructuredResolvedBlock =>
                    b.type === "contacts" || b.type === "price" || b.type === "openingHours",
                  )
                  .filter(structuredBlockRenders)
                  .map(structuredDescriptor);
                return (
                  <Fragment key={group.blocks[0].id}>
                    {tocBeforeBody}
                    <ArticlePerformanceScope blocks={analyticsBlocks} mode="info">
                      <ArticleInfoCard contacts={contactsBlock?.data} price={priceBlock?.data} openingHours={hoursBlock?.data} />
                    </ArticlePerformanceScope>
                  </Fragment>
                );
              }

              const block = group.block;
              if (block.type === "intro" || duplicateHeadingIds.has(block.id)) return null;

              if (collectionRunIds.has(block.id)) {
                const items = collectionRunItemsByStartId.get(block.id);
                if (!items) return null;
                return (
                  <Fragment key={block.id}>
                    {tocBeforeBody}
                    <div className="my-6"><CollectionPersonalList items={items} /></div>
                  </Fragment>
                );
              }

              const body = (() => {
                if (block.type === "text") {
                  const legacyEmbed = parseArticleEmbed(block.text);
                  if (legacyEmbed?.provider === "youtube") return <ArticleEmbedBlock value={block.text} />;
                  return (
                    <div
                      className="font-serif leading-[1.75] md:leading-[1.8] text-foreground/95 mb-6 md:mb-7 last:mb-0 [&_p]:mb-4 [&_p:last-child]:mb-0 [&_ul]:my-3 [&_ol]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_a]:decoration-primary/40 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-muted-foreground"
                      dangerouslySetInnerHTML={{ __html: articleBlockHtmlForPublic(block.text, "text") }}
                    />
                  );
                }
                if (block.type === "quote") {
                  return (
                    <blockquote className="not-prose">
                      <div className="min-w-0">
                        <div
                          className="font-serif [&_em]:italic [&_i]:italic [&_p]:mb-3 [&_p:last-child]:mb-0"
                          dangerouslySetInnerHTML={{ __html: articleBlockHtmlForEditor(block.text, "quote") }}
                        />
                        {(block.attribution || block.authorRole) ? (
                          <footer className="mt-3 text-sm font-normal not-italic text-muted-foreground font-sans">
                            {block.attribution && <span>— {block.attribution}</span>}
                            {block.attribution && block.authorRole && <span className="mx-1.5">·</span>}
                            {block.authorRole && <span>{block.authorRole}</span>}
                          </footer>
                        ) : null}
                      </div>
                    </blockquote>
                  );
                }
                if (block.type === "callout") return <ArticleCalloutBlock variant={block.variant} title={block.title} text={block.text} />;
                if (block.type === "heading") {
                  const Tag = block.level === 2 ? "h2" : "h3";
                  const cls = block.level === 2
                    ? `not-prose ${BLOCK_TITLE_CLASS} mt-10 md:mt-12 mb-4 scroll-mt-28 md:scroll-mt-32`
                    : "not-prose t-card text-foreground mt-8 md:mt-10 mb-3 scroll-mt-28 md:scroll-mt-32";
                  return (
                    <Tag
                      id={articleHeadingAnchorId(block.id)}
                      className={cn(cls, group.index === firstBodyBlockIndex && !tocBeforeBody && "!mt-4 md:!mt-6")}
                    >
                      {block.text}
                    </Tag>
                  );
                }
                if (block.type === "image") {
                  return (
                    <figure className="not-prose my-8 md:my-10">
                      {block.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          {...responsiveMediaImg(block.imageUrl, ARTICLE_IMAGE_SIZES, optimizeImages)}
                          alt={block.imageAlt}
                          width={block.imageWidth ?? undefined}
                          height={block.imageHeight ?? undefined}
                          loading="lazy"
                          decoding="async"
                          className="!m-0 w-full h-auto rounded-2xl"
                        />
                      ) : (
                        <div className="rounded-xl border border-dashed border-muted-foreground/30 bg-muted/30 p-8 text-center text-sm text-muted-foreground">Изображение не найдено (mediaId)</div>
                      )}
                      {block.imageCaption ? <figcaption className="!mt-2 px-1 text-center font-sans text-sm leading-snug text-muted-foreground">{block.imageCaption}</figcaption> : null}
                    </figure>
                  );
                }
                if (block.type === "gallery") return <ArticleGallery optimizeImages={optimizeImages} images={block.images} presentation={block.presentation} caption={block.caption} />;
                if (block.type === "embed") return <ArticleEmbedBlock value={block.embedHtml} caption={block.caption} />;
                if (block.type === "dynamicAfisha") return <ArticleDynamicAfishaBlock data={block.afisha} />;
                if (block.type === "info") {
                  const descriptor = structuredBlockRenders(block) ? [structuredDescriptor(block)] : [];
                  return <ArticlePerformanceScope blocks={descriptor} mode="info"><ArticleInfoCard data={block.data} /></ArticlePerformanceScope>;
                }
                if (block.type === "activityCard") {
                  const card = renderActivityCard(block);
                  // Editorial cards in collections are not part of CollectionPersonalList;
                  // give them the same deliberate vertical rhythm after duplicate headings are hidden.
                  return publicationType === "COLLECTION" ? <div className="my-8 md:my-10">{card}</div> : card;
                }
                return null;
              })();

              return (
                <Fragment key={block.id}>
                  {tocBeforeBody}
                  {body}
                </Fragment>
              );
            })}
          </ArticleContent>
        </ArticlePerformanceProvider>

        <PublicationTagLinks tags={tags} citySlug={citySlug} className="mt-8 md:mt-10" />

        {/* В ленте статей обсуждения ставит ArticleIntermission, после реакций.
            В предпросмотре черновика articleId не передаётся. */}
        {articleId && continuousVariant === "standalone" ? (
          <PublicationDiscussions articleId={articleId} title={title} caption={categoryLabel} />
        ) : null}

        {showJournalFooter ? (
          <footer className="mt-14 md:mt-16 pt-8 border-t border-border/60 text-sm text-muted-foreground">
            <Link href={footerHref} className="text-primary hover:underline underline-offset-2">← Все материалы</Link>
          </footer>
        ) : null}
      </article>
    </div>
  );
}
