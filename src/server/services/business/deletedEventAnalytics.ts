import prisma from "@/lib/prisma";

/** Immutable business scope, captured from the canonical event at deletion. */
export async function loadDeletedEventAnalyticsRows(businessId: string) {
  const rows = await prisma.deletedEventPublication.findMany({
    where: { businessId },
    select: { id: true, title: true, deletedAt: true },
  });
  return rows.map(({ deletedAt, ...row }) => ({ ...row, updatedAt: deletedAt, status: "DELETED" as const }));
}

export function mergeEventAnalyticsRows<T extends { id: string }>(live: T[], history: T[]): T[] {
  const existing = new Set(live.map((row) => row.id));
  return [...live, ...history.filter((row) => !existing.has(row.id))];
}
