import { Prisma } from "@prisma/client";

/**
 * Serialises slug changes of one entity: without the lock a parallel change reads the
 * same old slug and the address in between never reaches the redirect history.
 */
export async function lockSlugOwner(
  tx: Prisma.TransactionClient,
  table: "Activity" | "Place" | "Offer" | "Route" | "Article",
  id: string,
): Promise<void> {
  await tx.$queryRaw(Prisma.sql`SELECT 1 FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id} FOR NO KEY UPDATE`);
}
