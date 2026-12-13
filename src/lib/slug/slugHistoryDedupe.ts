import { Prisma } from "@prisma/client";

/**
 * Запись «старый сегмент URL → сущность»; при дубликате (повторный прогон) — no-op.
 * ON CONFLICT DO NOTHING, а не catch P2002: после ошибки PostgreSQL отменяет всю транзакцию,
 * и возврат к прежнему адресу (A → B → A → B) переставал сохраняться.
 */
export async function createActivitySlugHistoryIgnoreDuplicate(
  tx: Prisma.TransactionClient,
  activityId: string,
  slug: string,
  cityId?: string | null,
): Promise<void> {
  await tx.activitySlugHistory.createMany({ data: [{ activityId, slug, cityId }], skipDuplicates: true });
}

export async function createPlaceSlugHistoryIgnoreDuplicate(
  tx: Prisma.TransactionClient,
  placeId: string,
  slug: string,
  cityId?: string | null,
): Promise<void> {
  await tx.placeSlugHistory.createMany({ data: [{ placeId, slug, cityId }], skipDuplicates: true });
}

export async function createOfferSlugHistoryIgnoreDuplicate(
  tx: Prisma.TransactionClient,
  offerId: string,
  slug: string,
  cityId?: string | null,
): Promise<void> {
  await tx.offerSlugHistory.createMany({ data: [{ offerId, slug, cityId }], skipDuplicates: true });
}

export async function createArticleSlugHistoryIgnoreDuplicate(
  tx: Prisma.TransactionClient,
  articleId: string,
  slug: string,
  cityId?: string | null,
): Promise<void> {
  await tx.articleSlugHistory.createMany({ data: [{ articleId, slug, cityId }], skipDuplicates: true });
}

export async function createRouteSlugHistoryIgnoreDuplicate(
  tx: Prisma.TransactionClient,
  routeId: string,
  slug: string,
): Promise<void> {
  await tx.routeSlugHistory.createMany({ data: [{ routeId, slug }], skipDuplicates: true });
}
