import { prismaBase } from "@/lib/prisma";
import { getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";
import { resolveCanonicalEventPublicPathById } from "@/lib/business/resolveCanonicalEventPublicPath";

export type EventGoneResolution = { kind: "gone" } | { kind: "redirect"; path: string };

export async function resolveDeletedEventUrl(pathname: string): Promise<EventGoneResolution | null> {
  const row = await prismaBase.deletedEventUrl.findUnique({
    where: { path: pathname }, select: { activityId: true, replacementActivityId: true },
  });
  if (!row) return null;
  if (!row.replacementActivityId || row.replacementActivityId === row.activityId) return { kind:"gone" };
  const target = await prismaBase.activity.findFirst({
    where: { AND: [{ id: row.replacementActivityId, type:"EVENT", status:"PUBLISHED" }, getPublicActivityDetailWhere()] },
    select: { id:true },
  });
  if (!target) return { kind:"gone" };
  const path = await resolveCanonicalEventPublicPathById(target.id);
  if (!path || path === pathname || !/^\/[a-z-]+\/events\/[^/]+$/i.test(path) ||
      await prismaBase.deletedEventUrl.findUnique({ where: { path }, select: { path:true } })) return { kind:"gone" };
  return { kind:"redirect", path };
}
