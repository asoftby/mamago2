import type { Prisma } from "@prisma/client";

/**
 * Правило городов для занятий только онлайн без места (решение владельца 22.12.2026):
 * они видны в каталоге «Занятия» каждого города. Чтобы изменить правило, достаточно этой функции;
 * `null` — в этом городе их не показывать.
 *
 * В счётчики территорий и в решение об индексации страниц такие занятия не входят.
 */
export function placelessClassesInCityWhere(_cityId: string): Prisma.OfferWhereInput | null {
  return { placeId: null };
}
