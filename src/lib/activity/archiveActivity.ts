import { ContentStatus } from "@prisma/client";
import { prismaBase, searchIndexer } from "@/lib/prisma";
import { syncEventHomeStories } from "@/server/stories/homeStoryItems";
import { assertContentLifecycleOperationAllowed } from "@/server/services/contentLifecycleOperation.service";
import { capturePublishedEventSeoArchive } from "@/server/services/events/eventSeoHistory";

export async function archiveActivityById(id: string): Promise<void> {
  await prismaBase.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
    await assertContentLifecycleOperationAllowed({ contentType: "EVENT", contentId: id, operation: "archiveContent", prisma: tx });
    await capturePublishedEventSeoArchive(tx,id);
    await tx.activity.update({
      where: { id }, data: { status: ContentStatus.ARCHIVED }, select: { id: true },
    });
  });
  await searchIndexer.upsertActivity(id);
  await syncEventHomeStories(id);
}
