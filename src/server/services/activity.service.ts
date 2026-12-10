import { prisma, prismaBase, searchIndexer } from "@/lib/prisma";
import type { Activity, ActivitySession, ActivityType, ScheduleMode, User } from "@prisma/client";
import { ContentStatus, Prisma } from "@prisma/client";
import { captureEventBookingQuotaState, assertEventBookingQuotaAfterMutation } from "@/server/services/booking/eventBookingQuota.service";
import { canManageActivityById, resolveCanonicalActivityBusinessId } from "@/lib/auth/activityAccess";
import { eventSeoDeletionBlockReason } from "@/server/services/events/eventSeoDeletionReview";
import { reserveDeletedEventUrls } from "@/server/services/events/eventSeoHistory";
import { detachImportedRecordsForCatalogEntity } from "@/server/modules/import/services/import-link-reconciliation.service";
import { assertContentLifecycleOperationAllowed, ContentLifecycleOperationError } from "@/server/services/contentLifecycleOperation.service";

export type CreateActivityInput = {
  title: string;
  shortDesc: string;
  description?: string;
  cityId: string;
  coverImageUrl?: string;
  priceFrom?: number;
  currency?: string;
  ageLabel?: string;
  businessId?: string;
  createdBy: string;
  sessions?: Date[]; // Array of session start times
  type: ActivityType;
  scheduleMode: ScheduleMode;
};

export type UpdateActivityInput = {
  title?: string;
  shortDesc?: string;
  description?: string;
  cityId?: string;
  coverImageUrl?: string;
  priceFrom?: number;
  currency?: string;
  ageLabel?: string;
  sessions?: Date[]; // Replaces all existing sessions
};

export type ActivityWithSessions = Activity & {
  sessions: ActivitySession[];
};

/**
 * Create a new activity
 */
export async function createActivity(
  input: CreateActivityInput
): Promise<ActivityWithSessions> {
  const { sessions, createdBy, ...activityData } = input;

  const activity = await prisma.activity.create({
    data: {
      ...activityData,
      ownerUserId: createdBy,
      sessions: sessions
        ? {
            create: sessions.map((startsAt) => ({ startsAt })),
          }
        : undefined,
    },
    include: {
      sessions: {
        where: { withdrawnAt: null },
        orderBy: { startsAt: "asc" },
      },
    },
  });

  return activity as ActivityWithSessions;
}

/**
 * Update an existing activity
 */
export async function updateActivity(
  activityId: string,
  input: UpdateActivityInput
): Promise<ActivityWithSessions> {
  const { sessions, ...activityData } = input;

  const activity = await prismaBase.$transaction(async tx => {
    const quotaBefore = await captureEventBookingQuotaState(tx, activityId);
    if (!quotaBefore) await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${activityId} FOR UPDATE`;
    const existingActivity = await tx.activity.findUnique({where:{id:activityId},select:{status:true}});
    if (!existingActivity || existingActivity.status==="DELETED") throw new Error("Activity not found");
    let applySessionsUpdate = sessions !== undefined;
    const existingSessions = applySessionsUpdate ? await tx.activitySession.findMany({
      where: { activityId },
      orderBy: [{ withdrawnAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }],
      select: { id:true, source:true, startsAt:true, withdrawnAt:true },
    }) : [];
    const hasImportedSessions = existingSessions.some((s) => s.source != null);
    if (hasImportedSessions) {
      applySessionsUpdate = false;
    }
    if (applySessionsUpdate) {
      const now = new Date();
      const desired = new Map((sessions ?? []).map(date => [date.getTime(), date]));
      const retired: string[] = [];
      const reactivated: string[] = [];
      for (const session of existingSessions) {
        if (desired.delete(session.startsAt.getTime())) {
          if (session.withdrawnAt) reactivated.push(session.id);
        } else if (!session.withdrawnAt) retired.push(session.id);
      }
      if (retired.length) {
        const where = { activityId, source: null, id:{in:retired} };
        // A saved plan or external ticket does not need a BookingRequest FK.
        await tx.activitySession.updateMany({where:{...where,withdrawnAt:null},data:{withdrawnAt:now}});
      }
      if (reactivated.length) await tx.activitySession.updateMany({
        where:{activityId,source:null,id:{in:reactivated}},data:{withdrawnAt:null},
      });
      if (desired.size) await tx.activitySession.createMany({data:[...desired.values()].map(startsAt=>({activityId,startsAt}))});
    }
    const updated = await tx.activity.update({
      where:{id:activityId},data:activityData,
      include:{sessions:{where:{withdrawnAt:null},orderBy:{startsAt:"asc"}}},
    });
    await assertEventBookingQuotaAfterMutation(tx, activityId, quotaBefore);
    return updated;
  });
  await searchIndexer.upsertActivity(activityId);

  return activity as ActivityWithSessions;
}

/**
 * Get activity by ID with sessions
 */
export async function getActivityById(
  activityId: string
): Promise<ActivityWithSessions | null> {
  return await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      sessions: {
        where: { withdrawnAt: null },
        orderBy: { startsAt: "asc" },
      },
    },
  }) as ActivityWithSessions | null;
}

/**
 * List activities for a business
 */
export async function listBusinessActivities(
  businessId: string
): Promise<ActivityWithSessions[]> {
  return await prisma.activity.findMany({
    where: { businessId },
    include: {
      sessions: {
        where: { withdrawnAt: null },
        orderBy: { startsAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  }) as ActivityWithSessions[];
}

/**
 * Delete an activity
 */
export async function deleteActivity(
  activityId: string,
  actor: Pick<User, "id" | "role">,
  options: { draftOnly?: boolean } = {},
): Promise<void> {
  let operation: "deleteDraft" | "deleteArchived" = "deleteDraft";
  const operationError = (message: string, code: string, statusCode = 409, reasons?: string[]) =>
    new ContentLifecycleOperationError({
      message, code, statusCode, reasons, operation, destructiveLevel: "hard",
    });

  try {
    await prismaBase.$transaction(async (tx) => {
      // Lock the parent before the dependency check. This also serializes FK writers.
      await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${activityId} FOR UPDATE`;
      const activity = await tx.activity.findUnique({
        where: { id: activityId },
        select: {
          id: true, type: true, status: true, title: true, createdAt: true,
          businessId: true, placeId: true, place: { select: { ownerBusinessId: true } },
          seoArchive: { select: { activityId: true } },
        },
      });
      if (!activity) throw operationError("Событие не найдено", "EVENT_NOT_FOUND", 404);

      const businessId = resolveCanonicalActivityBusinessId(activity, activity.place);
      const isStaff = actor.role === "ADMIN" || actor.role === "MODERATOR";
      // Match existing content.update policy: active OWNER/MANAGER of the canonical business.
      // Resolve in this transaction rather than trusting a client or platform BUSINESS_OWNER role.
      const membership = !isStaff && businessId ? await tx.businessMember.findFirst({
        where: {
          businessId, userId: actor.id, isActive: true, role: { in: ["OWNER", "MANAGER"] },
          business: { operationalStatus: "ACTIVE" },
        },
        select: { id: true },
      }) : null;
      if (!isStaff && !membership) {
        throw operationError("Событие не найдено", "EVENT_NOT_FOUND", 404);
      }

      operation = !options.draftOnly && activity.status === ContentStatus.ARCHIVED ? "deleteArchived" : "deleteDraft";
      await assertContentLifecycleOperationAllowed({
        contentType: activity.type === "EVENT" ? "EVENT" : "ACTIVITY",
        contentId: activityId,
        operation,
        status: activity.status,
        actorRole: actor.role,
        businessEventDeleteAuthorized: activity.type === "EVENT" && Boolean(membership),
        prisma: tx,
      });

      if (activity.type === "EVENT") {
        // UserEvent deliberately has no Activity FK. Preserve its immutable reporting identity,
        // including archived events with no actions yet and drafts with existing analytics.
        const hasHistory = Boolean(activity.seoArchive) || activity.status === ContentStatus.ARCHIVED ||
          Boolean(await tx.moderationLog.findFirst({where:{entityType:"ACTIVITY",entityId:activityId,action:"APPROVE"},select:{id:true}})) ||
          Boolean(await tx.userEvent.findFirst({
            where: { entityType: "EVENT", entityId: activityId }, select: { id: true },
          }));
        if (hasHistory) {
          if (await tx.eventConsolidation.findFirst({where:{OR:[{sourceActivityId:activityId},{targetActivityId:activityId}]},select:{sourceActivityId:true}})) throw operationError("Событие связано с объединённой публикацией; требуется отдельное решение администратора", "EVENT_CONSOLIDATION_LINKED");
          const seoBlock = await eventSeoDeletionBlockReason(tx,activityId);
          if (seoBlock) throw operationError(seoBlock,"EVENT_SEO_REVIEW_REQUIRED");
          await reserveDeletedEventUrls(tx,activityId);
          await tx.deletedEventPublication.create({
            data: { id: activityId, businessId: activity.businessId ?? businessId, title: activity.title, createdAt: activity.createdAt },
          });
        }
        await tx.mediaUsage.deleteMany({ where: { entityType: "EVENT", entityId: activityId } });
      }
      await detachImportedRecordsForCatalogEntity({
        entityType: "ACTIVITY", entityId: activityId,
        reason: "Связанное событие было удалено и больше не считается активной сущностью каталога.",
      }, tx);
      await tx.searchDocument.deleteMany({ where: { entityType: "activity", entityId: activityId } });
      if (activity.type === "EVENT") {
        await tx.homeStoryItem.updateMany({
          where: { sourceType: "EVENT", sourceId: activityId, status: "ACTIVE" },
          data: { status: "INACTIVE", inactiveReason: "Исходное событие удалено" },
        });
      }
      await tx.activity.delete({ where: { id: activityId } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2025", "P2034"].includes(error.code)) {
      throw operationError("Событие изменилось или появились связанные данные. Обновите список и повторите попытку.", "CONTENT_DELETE_CONFLICT");
    }
    throw error;
  }
  // Serialize with any earlier indexing request in this process; missing Activity removes the document.
  await searchIndexer.upsertActivity(activityId);
}

/**
 * Check if user can manage activity (business-first; legacy ownerUserId fallback).
 */
export async function canManageActivity(
  user: Pick<User, "id" | "role">,
  activityId: string
): Promise<boolean> {
  return canManageActivityById(user, activityId);
}
