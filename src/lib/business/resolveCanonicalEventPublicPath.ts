import prisma from "@/lib/prisma";
import { canonicalPublicActivityPath } from "@/lib/business/eventPublicLink";
import { findActivityBySlug } from "@/lib/slug/activitySlugService";
import { ActivityType } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";

async function citySlugById(
  cityId: string | null | undefined,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  const id = typeof cityId === "string" ? cityId.trim() : "";
  if (!id) return null;
  const city = await db.city.findUnique({
    where: { id },
    select: { slug: true },
  });
  return city?.slug ?? null;
}

export async function resolveCanonicalEventPublicPathById(
  activityId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  const activity = await db.activity.findUnique({
    where: { id: activityId },
    select: {
      id: true,
      slug: true,
      cityId: true,
      place: {
        select: {
          city: { select: { slug: true } },
        },
      },
      venue: {
        select: {
          cityId: true,
          place: {
            select: {
              city: { select: { slug: true } },
            },
          },
        },
      },
    },
  });

  if (!activity) return null;

  const activityCitySlug = await citySlugById(activity.cityId, db);
  const venueCitySlug =
    activity.venue?.place?.city?.slug ??
    (await citySlugById(activity.venue?.cityId, db));

  return canonicalPublicActivityPath({
    activityId: activity.id,
    activitySlug: activity.slug,
    activityCitySlug,
    placeCitySlug: activity.place?.city?.slug ?? null,
    venueCitySlug,
  });
}

export async function resolveCanonicalEventPublicPathBySlugOrId(
  slugOrId: string,
): Promise<string | null> {
  const bySlug = await findActivityBySlug(slugOrId);
  const resolvedId = bySlug?.activityId ?? slugOrId;
  const pub = getPublicActivityDetailWhere();
  const pubParts = (pub.AND ?? []) as Prisma.ActivityWhereInput[];

  const activity = await prisma.activity.findFirst({
    where: {
      AND: [{ id: resolvedId }, { type: ActivityType.EVENT }, ...pubParts],
    },
    select: {
      id: true,
      slug: true,
      cityId: true,
      place: { select: { city: { select: { slug: true } } } },
      venue: {
        select: {
          cityId: true,
          place: { select: { city: { select: { slug: true } } } },
        },
      },
    },
  });

  if (!activity) return null;

  const activityCitySlug = await citySlugById(activity.cityId);
  const venueCitySlug =
    activity.venue?.place?.city?.slug ?? (await citySlugById(activity.venue?.cityId));

  return canonicalPublicActivityPath({
    activityId: activity.id,
    activitySlug: activity.slug,
    activityCitySlug,
    placeCitySlug: activity.place?.city?.slug ?? null,
    venueCitySlug,
  });
}
