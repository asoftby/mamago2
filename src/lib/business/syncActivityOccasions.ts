/**
 * Sync ActivityOccasion links for a given activity.
 * Replaces non-editorial occasion links, preserving dormant editorial links with the provided occasionIds.
 * An empty array removes only non-editorial links.
 *
 * Uses prismaBase (not the extended client) so that activityOccasion
 * is available on the transaction client type.
 */
import { prismaBase } from "@/lib/prisma";

export async function syncActivityOccasions(
  activityId: string,
  occasionIds: string[],
): Promise<void> {
  await prismaBase.$transaction(async (tx) => {
    // Preserve dormant links so switching back to public restores them.
    await tx.activityOccasion.deleteMany({ where: { activityId, occasion: { editorialOnly: false } } });

    if (occasionIds.length === 0) return;

    // Verify occasions exist and are active (ignore invalid ids silently)
    const valid = await tx.occasion.findMany({
      where: { id: { in: occasionIds }, isActive: true, editorialOnly: false },
      select: { id: true },
    });

    if (valid.length === 0) return;

    await tx.activityOccasion.createMany({
      data: valid.map((o) => ({ activityId, occasionId: o.id })),
      skipDuplicates: true,
    });
  });
}
