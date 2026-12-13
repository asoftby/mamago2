/**
 * /blog/[slug] — REGION- and COUNTRY-scope articles (they share this
 * national URL namespace; cityId IS NULL for both).
 *
 * If the slug belongs to a CITY article (geoScope === CITY), issue a
 * 308 permanent redirect to /{city}/blog/{slug}.
 */
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import {
  buildCityPublicPath,
  buildNationalArticlePath,
} from "@/lib/routing/cityPaths";
import { resolveArticleCanonicalUrl } from "@/lib/seo/resolveArticleCanonicalUrl";
import { notFound, permanentRedirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { ArticleHeader } from "@/components/article/ArticleHeader";
import { ArticleContent } from "@/components/article/ArticleContent";
import { ArticleEventCardBlock } from "@/components/article/blocks/ArticleEventCardBlock";
import { ArticlePlaceCardBlock } from "@/components/article/blocks/ArticlePlaceCardBlock";
import { ArticleOfferCardBlock } from "@/components/article/blocks/ArticleOfferCardBlock";
import { ArticleRouteCardBlock } from "@/components/article/blocks/ArticleRouteCardBlock";
import { ArticlePlacesShowcaseBlock } from "@/components/article/blocks/ArticlePlacesShowcaseBlock";
import prisma from "@/lib/prisma";
import { findArticleBySlug } from "@/lib/slug/articleSlugService";
import { buildArticleJsonLd } from "@/lib/seo/schema/buildArticleJsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/schema/buildBreadcrumbJsonLd";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildOgMeta } from "@/lib/seo/buildOgMeta";
import type { ArticleVm } from "@/lib/blog/articleTypes";
import { AnalyticsDetailBeacon } from "@/components/analytics/AnalyticsDetailBeacon";
import { loadArticleMvpBySlugPublic } from "@/lib/article/articleMvpRenderData";
import { articleMetaDescription } from "@/lib/article/articleMetaDescription";
import { ArticleMvpView } from "@/components/article/mvp/ArticleMvpView";
import { BreakingNewsView } from "@/components/article/mvp/BreakingNewsView";
import { BreakingNewsLazyNext } from "@/components/journal/BreakingNewsLazyNext";
import { ContinuousArticleReader } from "@/components/article/continuous/ContinuousArticleReader";
import {
  incrementPublishedArticleViews,
  shouldCountPublishedArticleViewRequest,
} from "@/lib/article/articleViews";
import {
  findNextArticlePreviewInSection,
  loadArticleContinuousContext,
} from "@/lib/article/nextArticleInSection";
import { buildContinuousArticleSeed } from "@/lib/article/buildContinuousArticleSeed";
import { resolveArticleGeoHeaderLabel } from "@/lib/article/articleGeoHeaderLabel";
import { ArticleGeoLabelSync } from "@/components/article/ArticleGeoLabelSync";
import { getPublicPublishedArticleWhere } from "@/server/public/publicContentVisibility";

/**
 * Redirect to canonical city-scoped URL if the article is CITY-scoped.
 * Returns null if no redirect needed.
 */
async function resolveCityRedirect(slug: string): Promise<string | null> {
  // A national or regional slug takes precedence in its own /blog namespace.
  // City slugs are only unique within their city: never select one arbitrarily.
  if (await findArticleBySlug(slug, null)) return null;

  const matches = await prisma.article.findMany({
    where: { ...getPublicPublishedArticleWhere(), geoScope: "CITY", slug },
    take: 2,
    select: { city: { select: { slug: true } } },
  });
  if (matches.length > 1) return null;
  if (matches.length === 1 && matches[0].city?.slug) {
    return buildCityPublicPath({
      citySlug: matches[0].city.slug,
      type: "article",
      slug,
    });
  }

  const history = await prisma.articleSlugHistory.findMany({
    where: {
      slug,
      article: { ...getPublicPublishedArticleWhere(), geoScope: "CITY" },
    },
    take: 2,
    select: { articleId: true },
  });
  const ids = [...new Set(history.map(row => row.articleId))];
  if (ids.length !== 1) return null;
  const current = await prisma.article.findFirst({
    where: { id: ids[0], ...getPublicPublishedArticleWhere(), geoScope: "CITY" },
    select: { slug: true, city: { select: { slug: true } } },
  });
  return current?.slug && current.city?.slug
    ? buildCityPublicPath({
        citySlug: current.city.slug,
        type: "article",
        slug: current.slug,
      })
    : null;
}

async function redirectHistoricalNationalArticleSlug(slug: string): Promise<void> {
  const resolved = await findArticleBySlug(slug, null);
  if (!resolved?.isRedirect) return;
  const current = await prisma.article.findFirst({
    where: { id: resolved.articleId, ...getPublicPublishedArticleWhere() },
    select: { slug: true },
  });
  if (current?.slug && current.slug !== slug) {
    permanentRedirect(buildNationalArticlePath(current.slug));
  }
}

async function getArticle(slug: string): Promise<ArticleVm | null> {
  // REGION/COUNTRY scope: cityId IS NULL
  const resolved = await findArticleBySlug(slug, null);
  if (resolved) {
    const a = await prisma.article.findFirst({
      where: { id: resolved.articleId, ...getPublicPublishedArticleWhere() },
      select: {
        id: true,
        slug: true,
        title: true,
        subtitle: true,
        excerpt: true,
        heroImage: true,
        publishedAt: true,
        updatedAt: true,
        authorLabel: true,
        authorUser: {
          select: {
            displayName: true,
          },
        },
        category: {
          select: {
            nameRu: true,
          },
        },
        tags: {
          where: { isActive: true },
          select: {
            title: true,
          },
          orderBy: { sortOrder: "asc" },
        },
        seoTitle: true,
        seoDescription: true,
        seoH1: true,
        seoCanonicalUrl: true,
        seoOgTitle: true,
        seoOgDescription: true,
        seoOgImage: true,
        seoRobots: true,
        seoJsonLdOverride: true,
        noindex: true,
      },
    });
    if (!a) return null;
    return {
      slug: a.slug ?? slug,
      title: a.seoH1?.trim() || a.title,
      subtitle: a.subtitle ?? (a.excerpt ?? ""),
      category: "Журнал",
      readTime: 5,
      publishedAt: a.publishedAt ? a.publishedAt.toISOString().slice(0, 10) : "—",
      heroImage: a.heroImage,
      _redirectToSlug: resolved.isRedirect ? a.slug : null,
      _seo: a,
    };
  }
  return null;
}

async function getArticleSchemaData(articleId: string) {
  return prisma.article.findFirst({
    where: { id: articleId, ...getPublicPublishedArticleWhere() },
    select: {
      slug: true,
      updatedAt: true,
      seoCanonicalUrl: true,
      seoJsonLdOverride: true,
      seoTitle: true,
      geoScope: true,
      region: { select: { name: true } },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // If this is a CITY article, redirect immediately (metadata will follow)
  await redirectHistoricalNationalArticleSlug(slug);
  const cityRedirect = await resolveCityRedirect(slug);
  if (cityRedirect) {
    permanentRedirect(cityRedirect);
  }

  const publicBase = getCanonicalPublicAppUrl();
  // REGION/COUNTRY scope (cityId = null)
  const mvp = await loadArticleMvpBySlugPublic(slug, null);
  if (mvp) {
    const article = await prisma.article.findFirst({
      where: { id: mvp.id, ...getPublicPublishedArticleWhere() },
      select: {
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
    const title = article?.seoTitle?.trim() || `${mvp.title} — mamaGo`;
    const description = article?.seoDescription?.trim() || articleMetaDescription(mvp);
    const canonical = resolveArticleCanonicalUrl({
      seoCanonicalUrl: article?.seoCanonicalUrl,
      slug,
      geoScope: "COUNTRY",
      publicBase,
    });
    const noindex =
      article?.noindex === true ||
      (article?.seoRobots?.toLowerCase().includes("noindex") ?? false);
    return {
      ...buildOgMeta({
        title: article?.seoOgTitle?.trim() || title,
        description: article?.seoOgDescription?.trim() || description,
        image: article?.seoOgImage?.trim() || mvp.heroUrl,
        url: canonical,
        robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
      }),
      title,
      description,
      alternates: { canonical },
    };
  }
  const article = await getArticle(slug);
  if (!article) return {};
  if ("_redirectToSlug" in article && article._redirectToSlug) {
    permanentRedirect(buildNationalArticlePath(article._redirectToSlug));
  }
  const seo = "_seo" in article ? article._seo : undefined;
  const ogImageUrl =
    seo?.heroImage?.trim() || seo?.seoOgImage?.trim() || undefined;
  const noindexFlag =
    seo?.noindex === true || (seo?.seoRobots?.toLowerCase().includes("noindex") ?? false);
  const title = seo?.seoTitle?.trim() || `${article.title} — mamaGo`;
  const description = seo?.seoDescription?.trim() || article.subtitle;
  const canonical = resolveArticleCanonicalUrl({
    seoCanonicalUrl: seo?.seoCanonicalUrl,
    slug,
    geoScope: "COUNTRY",
    publicBase,
  });

  return {
    ...buildOgMeta({
      title: seo?.seoOgTitle?.trim() || title,
      description: seo?.seoOgDescription?.trim() || description,
      image: ogImageUrl,
      url: canonical,
      robots: noindexFlag ? { index: false, follow: false } : { index: true, follow: true },
    }),
    title,
    description,
    alternates: { canonical },
  };
}

// ─── Mock showcase places ────────────────────────────────────────────────────
const showcasePlaces = [
  {
    id: "1",
    title: "Парк Горького",
    href: "/places/park-gorkogo",
    category: "Парк",
    location: "Минск, Центральный район",
  },
  {
    id: "2",
    title: "Ботанический сад",
    href: "/places/botanicheskiy-sad",
    category: "Природа",
    location: "Минск, Советский район",
  },
  {
    id: "3",
    title: "Музей природы и экологии",
    href: "/places/muzey-prirody",
    category: "Музей",
    location: "Минск, Центральный район",
  },
  {
    id: "4",
    title: "Планетарий",
    href: "/places/planetariy",
    category: "Наука",
    location: "Минск",
  },
  {
    id: "5",
    title: "Минский зоопарк",
    href: "/places/zoopark",
    category: "Зоопарк",
    location: "Минск, Фрунзенский район",
  },
  {
    id: "6",
    title: "Студия керамики «Глина»",
    href: "/places/studiya-glina",
    category: "Мастер-классы",
    location: "Минск, Октябрьский район",
  },
  {
    id: "7",
    title: "Набережная Свислочи",
    href: "/places/naberezhnaya-svislochi",
    category: "Прогулки",
    location: "Минск",
  },
];

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // Redirect CITY articles to city-scoped URL
  await redirectHistoricalNationalArticleSlug(slug);
  const cityRedirect = await resolveCityRedirect(slug);
  if (cityRedirect) {
    permanentRedirect(cityRedirect);
  }

  const user = await getCurrentUser();
  const canEditPublishedArticle = user?.role === "ADMIN" || user?.role === "MODERATOR";
  // REGION/COUNTRY scope (cityId = null)
  const mvp = await loadArticleMvpBySlugPublic(slug, null);
  if (mvp) {
    const schemaArticle = await getArticleSchemaData(mvp.id);
    if (!schemaArticle) {
      notFound();
    }
    const publicBase = getCanonicalPublicAppUrl();
    const canonicalPath = buildNationalArticlePath(mvp.slug ?? slug);
    /** Header geo context: REGION → article's region, COUNTRY (incl. Breaking News) → «Беларусь». Never the URL-fallback city. */
    const articleGeoLabel = resolveArticleGeoHeaderLabel({
      geoScope: schemaArticle?.geoScope ?? "COUNTRY",
      cityName: null,
      regionName: schemaArticle?.region?.name ?? null,
    });
    const canonicalUrl = resolveArticleCanonicalUrl({
      seoCanonicalUrl: schemaArticle?.seoCanonicalUrl,
      slug: mvp.slug ?? slug,
      geoScope: "COUNTRY",
      publicBase,
    });
    const articleJsonLd =
      schemaArticle?.seoJsonLdOverride && typeof schemaArticle.seoJsonLdOverride === "object"
        ? (schemaArticle.seoJsonLdOverride as Record<string, unknown>)
        : buildArticleJsonLd({
            canonicalUrl,
            headline: mvp.title,
            description: mvp.excerpt,
            image: mvp.heroUrl,
            datePublished: mvp.publishedAt,
            dateModified: schemaArticle?.updatedAt,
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
        { name: "Журнал", path: "/blog" },
        { name: mvp.title, path: canonicalPath },
      ],
      publicBase,
    );
    const editHref =
      canEditPublishedArticle
        ? (
            mvp.publicationType === "BREAKING_NEWS"
              ? `/admin/content/publications/new?type=news&id=${mvp.id}&returnTo=${encodeURIComponent(canonicalPath)}`
              : `/admin/content/articles/${mvp.id}/edit?returnTo=${encodeURIComponent(canonicalPath)}`
          )
        : undefined;

    if (await shouldCountPublishedArticleViewRequest()) {
      await incrementPublishedArticleViews(mvp.id);
    }

    if (mvp.publicationType === "BREAKING_NEWS") {
      return (
        <>
          <ArticleGeoLabelSync label={articleGeoLabel} />
          <AnalyticsDetailBeacon entityType="ARTICLE" entityId={mvp.id} vertical="CITY" />
          <JsonLd
            data={[articleJsonLd, breadcrumbJsonLd].filter(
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
            articleHref={canonicalPath}
            coverImageUrl={mvp.heroUrl}
          />
          <BreakingNewsLazyNext initialArticleId={mvp.id} initialArticleHref={canonicalPath} />
        </>
      );
    }

    const continuous = await loadArticleContinuousContext(mvp.id);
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
        editHref={editHref}
        continuousVariant={continuous?.enabled ? "first" : "standalone"}
        journalFooterHref="/blog"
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
      continuous.geoScope === "COUNTRY"
    ) {
      const nextPreview = await findNextArticlePreviewInSection({
        currentArticleId: mvp.id,
        sectionId: continuous.section.id,
        cityId: null,
        geoScope: "COUNTRY",
        excludeIds: [],
      });
      const seed = buildContinuousArticleSeed({
        id: mvp.id,
        title: mvp.title,
        excerpt: mvp.excerpt,
        subtitle: mvp.subtitle,
        slug: mvp.slug ?? slug,
        publishedAt: mvp.publishedAt,
        heroUrl: mvp.heroUrl,
        heroAlt: mvp.heroAlt,
        blocks: [],
        categoryLabel: mvp.categoryLabel,
        author: mvp.author,
        tags: mvp.tags,
        section: continuous.section,
        geoScope: "COUNTRY",
        cityId: null,
        citySlug: null,
        documentTitle: schemaArticle?.seoTitle?.trim() || `${mvp.title} — mamaGo`,
        publicationType: mvp.publicationType,
      });
      const { blocks: _blocks, ...seedWithoutBlocks } = seed;
      void _blocks;

      return (
        <>
          <ArticleGeoLabelSync label={articleGeoLabel} />
          {/* DETAIL_OPEN comes from ContinuousArticleReader (article_view); no second beacon. */}
          <JsonLd
            data={[articleJsonLd, breadcrumbJsonLd].filter(
              (item): item is Record<string, unknown> => Boolean(item),
            )}
          />
          <ContinuousArticleReader
            seed={seedWithoutBlocks}
            citySlug={null}
            cityId={null}
            geoScope="COUNTRY"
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
        <ArticleGeoLabelSync label={articleGeoLabel} />
        <AnalyticsDetailBeacon entityType="ARTICLE" entityId={mvp.id} vertical="CITY" />
        <JsonLd
          data={[articleJsonLd, breadcrumbJsonLd].filter(
            (item): item is Record<string, unknown> => Boolean(item),
          )}
        />
        {articleView}
      </>
    );
  }

  const article = await getArticle(slug);
  if (!article) notFound();
  if ("_redirectToSlug" in article && article._redirectToSlug) {
    permanentRedirect(buildNationalArticlePath(article._redirectToSlug));
  }

  const seo = "_seo" in article ? article._seo : undefined;
  const publicBase = getCanonicalPublicAppUrl();
  const jsonLd =
    seo?.seoJsonLdOverride && typeof seo.seoJsonLdOverride === "object"
      ? (seo.seoJsonLdOverride as Record<string, unknown>)
      : seo
        ? buildArticleJsonLd({
            canonicalUrl: resolveArticleCanonicalUrl({
              seoCanonicalUrl: seo.seoCanonicalUrl,
              slug: article.slug,
              geoScope: "COUNTRY",
              publicBase,
            }),
            headline: seo.title,
            description: seo.excerpt,
            image: seo.heroImage || seo.seoOgImage,
            datePublished: seo.publishedAt,
            dateModified: seo.updatedAt,
            authorName: seo.authorUser?.displayName || seo.authorLabel,
            publisherName: "mamaGo",
            articleSection: seo.category?.nameRu,
            keywords: seo.tags?.map((tag) => tag.title),
            publicBaseUrl: publicBase,
          })
        : null;
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(
    [
      { name: "Главная", path: "/" },
      { name: "Журнал", path: "/blog" },
      { name: article.title, path: buildNationalArticlePath(article.slug) },
    ],
    publicBase,
  );
  const legacyEditHref =
    canEditPublishedArticle && seo?.id ? `/admin/content/articles/${seo.id}/edit?returnTo=${encodeURIComponent(buildNationalArticlePath(article.slug))}` : undefined;

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12 md:py-16">
      {"_seo" in article && article._seo?.id ? (
        <AnalyticsDetailBeacon
          entityType="ARTICLE"
          entityId={article._seo.id}
          vertical="CITY"
        />
      ) : null}
      <JsonLd data={[jsonLd, breadcrumbJsonLd].filter(Boolean) as Record<string, unknown>[]} />
      <ArticleHeader
        title={article.title}
        subtitle={article.subtitle}
        journalLabel="Обзоры и статьи"
        journalHref="/blog"
        category={article.category}
        categoryHref="/blog"
        readTime={article.readTime}
        publishedAt={article.publishedAt}
        editHref={legacyEditHref}
        heroImage={
          article.heroImage
            ? { src: article.heroImage, alt: article.title }
            : undefined
        }
      />

      <ArticleContent>
        {/* ── Intro ── */}
        <p>
          Минск — город, в котором всегда есть что открыть заново. Особенно если
          рядом дети, которым нужны впечатления, движение и немного волшебства.
        </p>
        <p>
          Мы собрали семь идей для насыщенных выходных — от тихих прогулок в
          парке до шумных мастер-классов, где можно испачкать руки в краске и
          унести домой что-то своё.
        </p>

        {/* ── Event block ── */}
        <ArticleEventCardBlock
          title="Весенний фестиваль в Парке Горького"
          href="/events/vesenniy-festival"
          dateLabel="22–23 марта"
          location="Минск, Парк Горького"
          ageLabel="0–12 лет"
          badge="Бесплатно"
        />

        {/* ── Section ── */}
        <h2>Мастер-классы: руки в дело</h2>
        <p>
          Несколько студий в городе принимают детей от 4 лет. Час за гончарным
          кругом — и ребёнок уходит с собственной миской, которую потом можно
          раскрасить.
        </p>

        <blockquote>
          <p>
            Лучшие воспоминания детства — это не вещи, а моменты. Дайте детям
            время, пространство и немного глины.
          </p>
        </blockquote>

        {/* ── Place block ── */}
        <ArticlePlaceCardBlock
          title="Студия керамики «Глина»"
          href="/places/studiya-glina"
          category="Мастер-классы"
          location="Минск, Октябрьский район"
          description="Гончарный круг, лепка, роспись — для детей от 4 лет"
        />

        {/* ── Section ── */}
        <h2>Природа и наука</h2>
        <p>
          Ботанический сад особенно хорош весной и летом. Оранжерея работает
          круглый год — там тропики, кактусы и огромные листья, которые дети
          обожают трогать.
        </p>
        <p>
          Музей природы и экологии — динозавры, чучела животных, интерактивные
          экспозиции. Дети в восторге, взрослые тоже узнают что-то новое.
        </p>

        <ul>
          <li>Работает ежедневно с 10:00 до 18:00</li>
          <li>Вход для детей до 5 лет — бесплатно</li>
          <li>Есть аудиогид на русском и белорусском</li>
        </ul>

        {/* ── Offer block ── */}
        <ArticleOfferCardBlock
          title="Семейный абонемент в Ботанический сад"
          href="/offers/botanicheskiy-sad-abonement"
          highlight="Неограниченные посещения на 3 месяца для семьи до 4 человек"
          badge="Спецпредложение"
          badgeVariant="promo"
        />

        {/* ── Section ── */}
        <h2>Велопрогулка по набережной</h2>
        <p>
          Свислочь, набережная, велодорожки — идеальный маршрут для семьи.
          Велосипеды можно взять в аренду прямо на месте. Маршрут несложный,
          подходит даже для самых маленьких.
        </p>

        {/* ── Route block ── */}
        <ArticleRouteCardBlock
          title="Велопрогулка по набережной Свислочи"
          href="/routes/velotropa-svisloch"
          city="Минск"
          stopCount={4}
          ageLabel="3+ лет"
          duration="~2 часа"
          description="Спокойный семейный маршрут вдоль реки с остановками у кафе и детских площадок"
        />

        <h2>Планетарий и звёзды</h2>
        <p>
          Звёздное небо над головой, рассказ о планетах и созвездиях. Сеансы
          идут около 45 минут — в самый раз для детей от 6 лет.
        </p>

        <hr />

        <p>
          Какой из вариантов выбрать — зависит от возраста детей и погоды. Но
          любой из них подарит воспоминания, которые останутся надолго.
        </p>

        {/* ── Final showcase ── */}
        <ArticlePlacesShowcaseBlock
          title="7 мест для семейных выходных в Минске"
          subtitle="Все места из этой статьи — в одной подборке"
          places={showcasePlaces}
          viewAllHref="/minsk/events"
          viewAllLabel="Смотреть все места"
        />
      </ArticleContent>
    </main>
  );
}
