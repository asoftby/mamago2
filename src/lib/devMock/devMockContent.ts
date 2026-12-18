import type { Prisma } from "@prisma/client";

/**
 * Markers of the DEV-only day-scenario mock catalog (scripts/ops/seed-day-scenario-mocks.ts).
 * Single source for the seed script and for the public filters below.
 */
export const MOCK_SOURCE = "day-scenario-mock";
export const MOCK_SLUG_PREFIX = "mock-dsm-";
export const MOCK_TITLE_PREFIX = "[MOCK]";

/**
 * Mock rows are hidden from the day builder pool and public search unless this env flag is "1"
 * (explicit opt-in for testing the engine against the seeded mock catalog locally/on DEV).
 */
export const INCLUDE_MOCK_CONTENT_ENV = "DAY_SCENARIO_INCLUDE_MOCKS";

export function includeMockContent(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env[INCLUDE_MOCK_CONTENT_ENV] === "1";
}

export function isMockContent(row: { slug?: string | null; title?: string | null }): boolean {
  return Boolean(row.slug?.startsWith(MOCK_SLUG_PREFIX) || row.title?.startsWith(MOCK_TITLE_PREFIX));
}

// slug is nullable: keep NULL slugs explicitly instead of relying on NOT(NULL LIKE ...) semantics.
const notMockRow = {
  AND: [
    { OR: [{ slug: null }, { NOT: { slug: { startsWith: MOCK_SLUG_PREFIX } } }] },
    { NOT: { title: { startsWith: MOCK_TITLE_PREFIX } } },
  ],
};

/** `{}` when mocks are opted in, otherwise a predicate that drops mock-marked activities. */
export function notMockActivityWhere(env: Readonly<Record<string, string | undefined>> = process.env): Prisma.ActivityWhereInput {
  return includeMockContent(env) ? {} : notMockRow;
}

/** `{}` when mocks are opted in, otherwise a predicate that drops mock-marked places. */
export function notMockPlaceWhere(env: Readonly<Record<string, string | undefined>> = process.env): Prisma.PlaceWhereInput {
  return includeMockContent(env) ? {} : notMockRow;
}
