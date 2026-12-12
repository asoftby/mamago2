import { Prisma } from "@prisma/client";
import { cache } from "react";
import { prismaBase } from "@/lib/prisma";
import { EVENT_LANDING_SLUGS, eventLandingPath, isEventLandingSlug, parseEventLandingPath, type EventLanding } from "@/lib/discovery/eventLandings";

type LandingAddress = { city: string; landing: EventLanding };

const redirectPaths = new Set<string>(
  JSON.parse(process.env.EVENT_LANDING_REDIRECT_PATHS ?? "[]"),
);

/**
 * Current slugs, IDs and history can resolve across city boundaries. Reserve
 * those globally, including unpublished/deleted rows, so status or type changes
 * and ambiguous historical slugs cannot turn an event address into a listing.
 * Snapshots and tombstones also independently claim their exact city paths.
 */
export async function listBlockedEventLandingAddresses(
  cities: readonly string[],
  db: Pick<typeof prismaBase, "$queryRaw"> = prismaBase,
): Promise<LandingAddress[]> {
  if (!cities.length) return [];

  const blocked = await db.$queryRaw<LandingAddress[]>`
    WITH global_claims AS MATERIALIZED (
      SELECT landing
      FROM unnest(ARRAY[${Prisma.join(EVENT_LANDING_SLUGS)}]::text[]) AS slugs(landing)
      WHERE EXISTS (SELECT 1 FROM "Activity" WHERE "slug" = landing OR "id" = landing)
         OR EXISTS (SELECT 1 FROM "ActivitySlugHistory" WHERE "slug" = landing)
    )
    SELECT city, landing
    FROM unnest(ARRAY[${Prisma.join(cities)}]::text[]) AS cities(city)
    CROSS JOIN unnest(ARRAY[${Prisma.join(EVENT_LANDING_SLUGS)}]::text[]) AS slugs(landing)
    WHERE landing IN (SELECT landing FROM global_claims)
       OR EXISTS (
         SELECT 1 FROM "EventSeoArchive"
         WHERE "citySlug" = city AND ("slug" = landing OR "activityId" = landing)
       )
       OR EXISTS (
         SELECT 1 FROM "DeletedEventUrl" WHERE "path" = '/' || city || '/events/' || landing
       )
  `;
  const blockedPaths = new Set(blocked.map(({ city, landing }) => eventLandingPath(city, landing)));
  for (const city of cities) {
    for (const landing of EVENT_LANDING_SLUGS) {
      const path = eventLandingPath(city, landing);
      if (redirectPaths.has(path) && !blockedPaths.has(path)) blocked.push({ city, landing });
    }
  }
  return blocked;
}

export const getBlockedEventLandingSlugs = cache(async (city: string) =>
  (await listBlockedEventLandingAddresses([city])).map(({ landing }) => landing),
);


export async function resolveEventLandingAddress(
  city: string,
  segment: string,
  getBlocked = getBlockedEventLandingSlugs,
): Promise<EventLanding | null> {
  if (!isEventLandingSlug(segment) || !parseEventLandingPath(eventLandingPath(city, segment))) return null;
  const blocked = await getBlocked(city);
  return blocked.includes(segment) ? null : segment;
}
