import type { ArticleLinkedItemKind, ArticlePublicationType, ContentStatus, GeoScope } from "@prisma/client";
import type { ArticleContentPayload } from "@/lib/publications/articleMvp";
import type { ArticleGeographyTargetInput } from "@/lib/article/articleGeographyTargets";

/** Элемент публикации (подборки) в порядке редактора. */
export type ArticleLinkedItemInput = {
  kind: ArticleLinkedItemKind;
  id: string;
};

export type ArticleLinkedItemSnapshot = ArticleLinkedItemInput & {
  /** Заголовок объекта для редактора; null — объект недоступен. */
  title: string | null;
};

/** Снимок для редактора статьи (админ API и клиент без Prisma runtime). */
export type ArticleEditorSnapshot = {
  id: string;
  title: string;
  slug: string | null;
  subtitle: string | null;
  excerpt: string | null;
  content: ArticleContentPayload;
  heroImage: string | null;
  coverImageId: string | null;
  coverImageUrl: string | null;
  authorUserId: string | null;
  authorLabel: string | null;
  cityContext: string | null;
  /** EventCategory с publicationType=ARTICLE */
  categoryId: string | null;
  occasionId?: string | null;
  seasonReviewedForStart?: string | null;
  evergreenConfirmed?: boolean;
  additionalCategoryIds?: string[];
  additionalGeographyTargets?: ArticleGeographyTargetInput[];
  /** null in UI = охват ещё не выбран (черновик). */
  geoScope: GeoScope | null;
  cityId: string | null;
  regionId: string | null;
  status: ContentStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  seoCanonicalUrl: string | null;
  seoOgTitle: string | null;
  seoOgDescription: string | null;
  seoOgImage: string | null;
  seoImageId: string | null;
  seoImageUrl: string | null;
  seoRobots: string | null;
  noindex: boolean;
  /** Discovery tags attached to this publication (global tags across all cities). */
  tagIds: string[];
  /** Тип публикации журнала (независим от рубрики). */
  publicationType: ArticlePublicationType;
  featured: boolean;
  pinned: boolean;
  /** «Актуально до»; обязателен для BREAKING_NEWS. */
  expiresAt: string | null;
  linkedItems: ArticleLinkedItemSnapshot[];
  views: number;
  updatedAt: string;
};

export type ArticleSaveInput = {
  title: string;
  slug: string | null;
  subtitle: string | null;
  excerpt: string | null;
  content: ArticleContentPayload;
  coverImageId: string | null;
  authorLabel: string | null;
  authorUserId: string | null;
  cityContext: string | null;
  categoryId: string | null;
  occasionId?: string | null;
  seasonReviewRequested?: boolean;
  /** Редактор подтвердил, что статья без повода намеренно постоянная. */
  evergreenConfirmed?: boolean;
  /** Season start displayed to the editor during approval. */
  seasonReviewStartsAt?: string | null;
  additionalCategoryIds?: string[];
  additionalGeographyTargets?: ArticleGeographyTargetInput[];
  /** undefined = не менять в БД; null = охват не выбран. */
  geoScope?: GeoScope | null;
  cityId?: string | null;
  regionId?: string | null;
  status: ContentStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  seoCanonicalUrl: string | null;
  seoOgTitle: string | null;
  seoOgDescription: string | null;
  seoRobots: string | null;
  noindex: boolean;
  /** Discovery tag IDs to attach to this publication. */
  tagIds?: string[];
  /** undefined = не менять (для новой статьи — ARTICLE, либо BREAKING_NEWS по маркеру subtitle). */
  publicationType?: ArticlePublicationType;
  featured?: boolean;
  pinned?: boolean;
  /** undefined = не менять; для новости null → publishedAt + 7 дней. */
  expiresAt?: string | null;
  /** undefined = не менять; порядок массива = порядок элементов. */
  linkedItems?: ArticleLinkedItemInput[];
};
