/**
 * /{city}/blog/[slug] — CITY-scope article page.
 *
 * Reads only articles where geoScope === CITY and cityId matches the city.
 * Redirects COUNTRY-scope articles to /blog/{slug}.
 * Redirects to current slug if a slug-history redirect is needed.
 */
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import {
  buildCityPublicPath,
} from "@/lib/routing/cityPaths";
import { resolveArticleCanonicalUrl } from "@/lib/seo/resolveArticleCanonicalUrl";
import { notFound, permanentRedirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { loadArticleMvpBySlugPublic } from "@/lib/article/articleMvpRenderData";
import { articleMetaDescription } from "@/lib/article/articleMetaDescription";
import { resolveCityArticlePublicRoute } from "@/lib/article/resolveCityArticlePublicRoute";
import { resolveCityBlogCategory } from "@/server/article/cityBlogCategories";
import { buildOgMeta } from "@/lib/seo/buildOgMeta";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { ArticleMvpView } from "@/components/article/mvp/ArticleMvpView";
import { BreakingNewsView } from "@/components/article/mvp/BreakingNewsView";
import { BreakingNewsLazyNext } from "@/components/journal/BreakingNewsLazyNext";
import { BlogArticleSectionSync } from "../../../blog/BlogArticleSectionSync";
import { ContinuousArticleReader } from "@/components/article/continuous/ContinuousArticleReader";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  incrementPublishedArticleViews,
  shouldCountPublishedArticleViewRequest,
} from "@/lib/article/articleViews";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";
import { buildArticleJsonLd } from "@/lib/seo/schema/buildArticleJsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/schema/buildBreadcrumbJsonLd";
import {
  findNextArticlePreviewInSection,
  loadArticleContinuousContext,
} from "@/lib/article/nextArticleInSection";
import { buildContinuousArticleSeed } from "@/lib/article/buildContinuousArticleSeed";
import { getPublicPublishedArticleWhere } from "@/server/public/publicContentVisibility";

interface PageProps {
  params: Promise<{ city: string; slug: string }>;
}

export const dynamic = "force-dynamic";

async function resolveCity(citySlug: string) {
  return findCityBySlug(citySlug.toLowerCase(), {
    isActive: true,
    select: { id: true, slug: true, name: true, regionId: true },
  });
}

function applyCityArticleRouteResolution(
  resolution: Awaited<ReturnType<typeof resolveCityArticlePublicRoute>>,
): { canonicalSlug: string; articleId: string } {
  if (resolution.kind === "not_found") notFound();
  if (resolution.kind === "national_redirect") permanentRedirect(resolution.path);
  if (resolution.kind === "canonical_redirect") permanentRedirect(resolution.path);
  return {
    canonicalSlug: resolution.canonicalSlug,
    articleId: resolution.articleId,
  };
}

export async function generateMetadata({ params }: PageProps) {
  const { city: cityParam, slug } = await params;
  const city = await resolveCity(cityParam);
  if (!city) notFound();

  const publicBase = getCanonicalPublicAppUrl();
  const route = applyCityArticleRouteResolution(
    await resolveCityArticlePublicRoute(slug, city),
  );

  const mvp = await loadArticleMvpBySlugPublic(route.canonicalSlug, city.id, { hydrateDynamicAfisha: false });
  if (!mvp) notFound();

  const article = await prisma.article.findFirst({
    where: { id: mvp.id, ...getPublicPublishedArticleWhere() },
    select: {
      geoScope: true,
      city: { select: { slug: true } },
      seoTitle: true,
      seoDescription: true,
      seoCanonicalUrl: true,
      seoOgTitle: true,
      seoOgDescription: true,
      seoOgImage: true,
      seoRobots: true,
      noindex: true,
    },
  });
  if (!article) notFound();

  const title = article.seoTitle?.trim() || `${mvp.title} — mamaGo`;
  const description = article.seoDescription?.trim() || articleMetaDescription(mvp);
  const canonical = resolveArticleCanonicalUrl({
    seoCanonicalUrl: article.seoCanonicalUrl,
    slug: route.canonicalSlug,
    geoScope: "CITY",
    citySlug: city.slug,
    publicBase,
  });
  const noindex =
    article.noindex === true ||
    (article.seoRobots?.toLowerCase().includes("noindex") ?? false);

  return applyGlobalRobotsOverride({
    ...buildOgMeta({
      title: article.seoOgTitle?.trim() || title,
      description: article.seoOgDescription?.trim() || description,
      image: article.seoOgImage?.trim() || mvp.heroUrl,
      url: canonical,
      robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
    }),
    title,
    description,
    alternates: { canonical },
  });
}

export default async function CityArticlePage({ params }: PageProps) {
  const { city: cityParam, slug } = await params;

  const city = await resolveCity(cityParam);
  if (!city) notFound();

  const user = await getCurrentUser();
  const canEdit = user?.role === "ADMIN" || user?.role === "MODERATOR";

  const route = applyCityArticleRouteResolution(
    await resolveCityArticlePublicRoute(slug, city),
  );

  const mvp = await loadArticleMvpBySlugPublic(route.canonicalSlug, city.id);
  if (!mvp) notFound();

  const articleRow = await prisma.article.findFirst({
    where: { id: mvp.id, ...getPublicPublishedArticleWhere() },
    select: {
      geoScope: true,
      slug: true,
      cityId: true,
      updatedAt: true,
      seoCanonicalUrl: true,
      seoJsonLdOverride: true,
      seoTitle: true,
      category: { select: { slug: true } },
    },
  });
  if (!articleRow?.slug) notFound();

  if (await shouldCountPublishedArticleViewRequest()) {
    await incrementPublishedArticleViews(mvp.id);
  }

  const publicBase = getCanonicalPublicAppUrl();
  const canonicalPath = buildCityPublicPath({
    citySlug: city.slug,
    type: "article",
    slug: articleRow.slug,
  });
  const editHref = canEdit
    ? mvp.publicationType === "BREAKING_NEWS"
      ? `/admin/content/publications/new?type=news&id=${mvp.id}&returnTo=${encodeURIComponent(canonicalPath)}`
      : `/admin/content/articles/${mvp.id}/edit?returnTo=${encodeURIComponent(canonicalPath)}`
    : undefined;
  const schemaJsonLd =
    articleRow.seoJsonLdOverride && typeof articleRow.seoJsonLdOverride === "object"
      ? (articleRow.seoJsonLdOverride as Record<string, unknown>)
      : buildArticleJsonLd({
          canonicalUrl: resolveArticleCanonicalUrl({
            seoCanonicalUrl: articleRow.seoCanonicalUrl,
            slug: articleRow.slug,
            geoScope: "CITY",
            citySlug: city.slug,
            publicBase,
          }),
          headline: mvp.title,
          description: mvp.excerpt,
          image: mvp.heroUrl,
          datePublished: mvp.publishedAt,
          dateModified: articleRow.updatedAt,
          authorName: mvp.author?.displayName,
          publisherName: "mamaGo",
          articleSection: mvp.categoryLabel,
          keywords: mvp.tags.map((tag) => tag.title),
          isNews: mvp.publicationType === "BREAKING_NEWS",
          publicBaseUrl: publicBase,
        });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: "Главная", path: "/" },
      { name: city.name, path: `/${city.slug}` },
      { name: mvp.title, path: canonicalPath },
    ],
    publicBase,
  );

  if (mvp.publicationType === "BREAKING_NEWS") {
    return (
      <>
        <BlogArticleSectionSync slug={articleRow.category?.slug ?? null} />
        <AnalyticsDetailBeacon entityType="ARTICLE" entityId={mvp.id} vertical="CITY" />
        <JsonLd
          data={[schemaJsonLd, breadcrumbJsonLd].filter(
            (item): item is Record<string, unknown> => Boolean(item),
          )}
        />
        <BreakingNewsView
          articleId={mvp.id}
          title={mvp.title}
          excerpt={mvp.excerpt}
          publishedAt={mvp.publishedAt}
          blocks={mvp.blocks}
          author={mvp.author}
          tags={mvp.tags}
          editHref={editHref}
          citySlug={city.slug}
          articleHref={canonicalPath}
          coverImageUrl={mvp.heroUrl}
        />
        <BreakingNewsLazyNext initialArticleId={mvp.id} initialArticleHref={canonicalPath} citySlug={city.slug} />
      </>
    );
  }

  const continuous = await loadArticleContinuousContext(mvp.id);
  const journalHref = `/${city.slug}/blog`;
  const resolvedCategory = articleRow.category?.slug
    ? await resolveCityBlogCategory(city, articleRow.category.slug)
    : null;
  const categoryHref = resolvedCategory
    ? `/${city.slug}/blog/category/${resolvedCategory.slug}`
    : undefined;
  const articleView = (
    <ArticleMvpView
      optimizeImages
      title={mvp.title}
      subtitle={mvp.subtitle}
        publicationType={mvp.publicationType}
      excerpt={mvp.excerpt}
      publishedAt={mvp.publishedAt}
      blocks={mvp.blocks}
      tags={mvp.tags}
      categoryLabel={mvp.categoryLabel}
      categoryHref={categoryHref}
      editHref={editHref}
      citySlug={city.slug}
      continuousVariant={continuous?.enabled ? "first" : "standalone"}
      journalFooterHref={journalHref}
      articleAriaLabel={mvp.title}
      articleId={mvp.id}
      articleHref={canonicalPath}
      coverImageUrl={mvp.heroUrl}
        coverCaption={mvp.coverCaption}
      author={mvp.author}
    />
  );

  if (
    continuous?.enabled &&
    continuous.section &&
    continuous.geoScope === "CITY"
  ) {
    const nextPreview = await findNextArticlePreviewInSection({
      currentArticleId: mvp.id,
      sectionId: continuous.section.id,
      cityId: city.id,
      geoScope: "CITY",
      excludeIds: [],
    });
    const seed = buildContinuousArticleSeed({
      id: mvp.id,
      title: mvp.title,
      excerpt: mvp.excerpt,
      subtitle: mvp.subtitle,
      slug: articleRow.slug,
      publishedAt: mvp.publishedAt,
      heroUrl: mvp.heroUrl,
      heroAlt: mvp.heroAlt,
      blocks: [],
      categoryLabel: mvp.categoryLabel,
      author: mvp.author,
      tags: mvp.tags,
      section: continuous.section,
      geoScope: "CITY",
      cityId: city.id,
      citySlug: city.slug,
      documentTitle: articleRow.seoTitle?.trim() || `${mvp.title} — mamaGo`,
      publicationType: mvp.publicationType,
    });
    const { blocks: _blocks, ...seedWithoutBlocks } = seed;
    void _blocks;

    return (
      <>
        <BlogArticleSectionSync slug={articleRow.category?.slug ?? null} />
        {/* DETAIL_OPEN comes from ContinuousArticleReader (article_view); no second beacon. */}
        <JsonLd
          data={[schemaJsonLd, breadcrumbJsonLd].filter(
            (item): item is Record<string, unknown> => Boolean(item),
          )}
        />
        <ContinuousArticleReader
          seed={seedWithoutBlocks}
          citySlug={city.slug}
          cityId={city.id}
          geoScope="CITY"
          section={continuous.section}
          initialNextPreview={nextPreview.preview}
          initialExhausted={nextPreview.exhausted}
          firstArticleSlot={articleView}
        />
      </>
    );
  }

  return (
    <>
      <BlogArticleSectionSync slug={articleRow.category?.slug ?? null} />
        <AnalyticsDetailBeacon entityType="ARTICLE" entityId={mvp.id} vertical="CITY" />
      <JsonLd
        data={[schemaJsonLd, breadcrumbJsonLd].filter(
          (item): item is Record<string, unknown> => Boolean(item),
        )}
      />
      {articleView}
    </>
  );
}
