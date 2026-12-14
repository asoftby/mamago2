import type { PrismaClient } from "@prisma/client";

import { syncActivityNextOccurrenceAt } from "@/lib/business/eventMutationSideEffects";
import { replaceActivitySessionsFromScheduleJson } from "@/lib/business/syncEventActivitySessions";
import type { NormalizedEventScheduleDraft } from "../../adapters/wordpress-db/normalizeEvent";

/**
 * Narrow model delegates for the existing session and nextOccurrenceAt
 * writers. The shared session updater additionally needs parameterized SQL
 * for batched updates; it scopes writes to the target activity's manual
 * sessions. No general migration or media delegates are exposed.
 */
export interface EventScheduleResyncTransactionClient {
  /** Used only by the shared, activity-scoped session bulk updater. */
  $executeRaw: PrismaClient["$executeRaw"];
  activity: Pick<PrismaClient["activity"], "update">;
  activitySession: Pick<
    PrismaClient["activitySession"],
    "createMany" | "deleteMany" | "updateMany" | "findFirst" | "findMany"
  >;
}

export interface EventScheduleResyncWriterPrismaClient {
  $transaction<T>(fn: (tx: EventScheduleResyncTransactionClient) => Promise<T>): Promise<T>;
}

export interface EventScheduleResyncResult {
  activityId: string;
  sessionsWritten: number;
  nextOccurrenceAt: Date | null;
  /**
   * True when replaceActivitySessionsFromScheduleJson() refused to touch
   * ActivitySession rows because the target Activity already has an
   * imported (source != null) session — sessionsWritten is 0 in that case
   * and nextOccurrenceAt was not resynced either. Not expected for
   * WordPress-migrated Activities (their sessions never carry a source),
   * but surfaced honestly rather than silently reported as a successful
   * resync (see BACKLOG-154 / PR #303 review).
   */
  skipped: boolean;
}

/**
 * One transaction, one Activity: reconcile `ActivitySession` rows
 * from the source-derived `scheduleDraft`, then resync `nextOccurrenceAt`
 * from whatever sessions now exist. Both steps already exist and are
 * already used by `EventCommitWriter` for CREATE/UPDATE — this function
 * reuses them verbatim, it does not reimplement session materialization.
 *
 * Neither shared writer changes Activity status, city, slug, title, owner,
 * venue, media or migration lineage.
 */
export async function resyncEventScheduleSessions(
  prisma: EventScheduleResyncWriterPrismaClient,
  input: { activityId: string; scheduleDraft: NormalizedEventScheduleDraft },
): Promise<EventScheduleResyncResult> {
  return prisma.$transaction(async (tx) => {
    const sessionsResult = await replaceActivitySessionsFromScheduleJson({
      prisma: tx,
      activityId: input.activityId,
      scheduleJson: input.scheduleDraft,
    });
    if (sessionsResult.skipped) {
      return {
        activityId: input.activityId,
        sessionsWritten: 0,
        nextOccurrenceAt: null,
        skipped: true,
      };
    }
    const nextOccurrenceAt = await syncActivityNextOccurrenceAt({
      prisma: tx,
      activityId: input.activityId,
    });
    return {
      activityId: input.activityId,
      sessionsWritten: sessionsResult.count,
      nextOccurrenceAt,
      skipped: false,
    };
  });
}
