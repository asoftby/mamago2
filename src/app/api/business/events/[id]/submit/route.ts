import { classifyPublication } from "@/server/offers/publicationClassification";
import { recordBusinessContentActivity } from "@/server/services/business/businessContentAssistantActivity.service";
import { deriveEventRequestBookingColumns } from "@/lib/event/eventRequestBookingColumns";
import {
  assertEventBookingQuotaAfterMutation,
  captureEventBookingQuotaState,
  EventBookingQuotaError,
} from "@/server/services/booking/eventBookingQuota.service";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma, { searchIndexer } from "@/lib/prisma";
import { ActivityType, ContentStatus, Prisma } from "@prisma/client";
import { fetchActivityEventRowSummary } from "@/lib/activity/fetchActivityEventRowSummary";
import { canPublishContentDirectly } from "@/lib/auth/businessContentAccess";
import {
  canManageActivityById,
  resolveCanonicalActivityBusinessId,
} from "@/lib/auth/activityAccess";
import { checkUserBusinessPermission } from "@/server/permissions/business-permissions";
import { assignActivitySlugIfMissing } from "@/lib/slug/activitySlugService";
import { ensurePublishedActivityHasSlug } from "@/lib/slug/publishSlugGuards";
import { revalidateEventMutationPaths } from "@/lib/business/eventMutationSideEffects";
import { resolvePendingLocationOnPublish } from "@/lib/business/resolvePendingLocationOnPublish";
import { assignSlugOnPublish } from "@/lib/slug/placeSlugService";
import { runAfterPublishResponse } from "@/server/utils/publishPipeline";
import { createRequestPerf } from "@/server/utils/requestPerf";
import {
  activitySessionsMatchScheduleJson,
  replaceActivitySessionsFromScheduleJson,
} from "@/lib/business/syncEventActivitySessions";
import { stableJsonStringify } from "@/lib/json/stableJsonStringify";
import { syncEventHomeStories } from "@/server/stories/homeStoryItems";
import { collectSessionTicketLinkErrors, hasManagedSessionTicketLinks, hasCompleteSessionTicketLinks } from "@/lib/event/sessionTicketLinks";
import { normalizeSessionTicketUrl } from "@/lib/event/sessionTicketUrl";
import { collectEventScheduleTimeOrderErrors } from "@/lib/business/validateEventScheduleTimeOrder";
import { assertNoDuplicateEventOccurrence, DuplicateEventOccurrenceError, DuplicateEventScopeError } from "@/server/services/business/businessEventDuplicates";
import { notifyAdminsPublicationSubmitted } from "@/server/services/notification.service";

function isPlatformContentStaff(role: string): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

/**
 * POST /api/business/events/[id]/submit
 * Submit event for moderation
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perf = createRequestPerf("publish:event:submit");
  try {
    const { id } = await params;
    perf.mark("parse-params");

    const user = await getCurrentUser();
    perf.mark("auth");

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }

    const summary = await fetchActivityEventRowSummary(id);
    if (!summary || summary.status === "DELETED") {
      return NextResponse.json(
        { error: "Event not found" },
        { status: 404 }
      );
    }

    if (!(await canManageActivityById(user, id))) {
      return NextResponse.json(
        { error: "Event not found" },
        { status: 404 }
      );
    }
    perf.mark("access-check");

    const existing = await prisma.activity.findFirst({
      where: {
        id,
        type: ActivityType.EVENT,
      },
      select: {
        id: true,
        title: true,
        shortDesc: true,
        description: true,
        coverImageId: true,
        ageTags: true,
        scheduleJson: true,
        bookingEnabled: true,
        bookingMode: true,
        businessId: true,
        placeId: true,
        place: { select: { ownerBusinessId: true } },
        status: true,
        slug: true,
        nextOccurrenceAt: true,
      },
    });
    perf.mark("fetch-existing");

    if (!existing) {
      return NextResponse.json(
        { error: "Event not found" },
        { status: 404 }
      );
    }

    if (!isPlatformContentStaff(user.role)) {
      const canonicalBusinessId = resolveCanonicalActivityBusinessId(
        existing,
        existing.place,
      );

      if (!canonicalBusinessId) {
        return NextResponse.json(
          { error: "Business access required", code: "BUSINESS_ACCESS_REQUIRED" },
          { status: 403 },
        );
      }

      const canPublish = await checkUserBusinessPermission(
        user,
        canonicalBusinessId,
        "content.publish",
      );
      if (!canPublish) {
        return NextResponse.json(
          { error: "Forbidden", code: "BUSINESS_CONTENT_PUBLISH_FORBIDDEN" },
          { status: 403 },
        );
      }

      const business = await prisma.business.findUnique({
        where: { id: canonicalBusinessId },
        select: { verificationStatus: true },
      });
      if (!business || business.verificationStatus !== "APPROVED") {
        return NextResponse.json(
          {
            error: "Business must be verified before submitting publications",
            code: "BUSINESS_NOT_APPROVED",
          },
          { status: 403 },
        );
      }
    }

    const errors: string[] = [];

    if (!existing.title || existing.title.trim().length < 3) {
      errors.push("Название должно содержать минимум 3 символа");
    }

    if (!existing.shortDesc || existing.shortDesc.trim().length < 10) {
      errors.push("Краткое описание должно содержать минимум 10 символов");
    }

    if (!existing.description || existing.description.trim().length < 20) {
      errors.push("Полное описание должно содержать минимум 20 символов");
    }

    if (!existing.coverImageId) {
      errors.push("Загрузите главное изображение");
    }

    errors.push(...collectEventScheduleTimeOrderErrors(existing.scheduleJson));
    errors.push(...collectSessionTicketLinkErrors(existing.scheduleJson));
    const ticketSchedule = existing.scheduleJson as Record<string, unknown> | null;
    // Do not impose new requirements on existing source-owned or legacy
    // events without an explicitly configured individual ticket schedule.
    if (ticketSchedule?.participationMode === "external-link" && hasManagedSessionTicketLinks(ticketSchedule)) {
      const common = ticketSchedule.ticketLink;
      if (typeof common === "string" && common.trim() && !normalizeSessionTicketUrl(common)) {
        errors.push("Некорректная общая ссылка на покупку билетов");
      } else if (!normalizeSessionTicketUrl(common) && !hasCompleteSessionTicketLinks(ticketSchedule)) {
        errors.push("Укажите общую ссылку на покупку билетов или ссылки для всех сеансов");
      }
    }

    perf.mark("validate-fields");

    if (errors.length > 0) {
      return NextResponse.json(
        { error: "Validation failed", errors },
        { status: 400 }
      );
    }

    const scheduleJsonForSync =
      existing.scheduleJson && typeof existing.scheduleJson === "object" && !Array.isArray(existing.scheduleJson)
        ? (existing.scheduleJson as Record<string, unknown>)
        : {};

    let sessionSyncRan = false;
    if (
      !(await activitySessionsMatchScheduleJson({
        prisma,
        activityId: id,
        scheduleJson: scheduleJsonForSync,
      }))
    ) {
      await prisma.$transaction(async (tx) => {
        const quotaBefore = await captureEventBookingQuotaState(tx, id);
        if (!quotaBefore) {
          await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${id} FOR UPDATE`;
        }
        await replaceActivitySessionsFromScheduleJson({ prisma: tx, activityId: id, scheduleJson: scheduleJsonForSync });
        await assertEventBookingQuotaAfterMutation(tx, id, quotaBefore);
      });
      sessionSyncRan = true;
      perf.mark("session-sync");
    } else {
      perf.mark("session-sync");
    }

    const now = new Date();
    const sessionsCount = await prisma.activitySession.count({
      where: { activityId: id, withdrawnAt: null },
    });

    const nextUpcomingSession = await prisma.activitySession.findFirst({
      where: {
        activityId: id,
        withdrawnAt: null,
        startsAt: { gte: now },
      },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true },
    });

    if (sessionsCount === 0) {
      return NextResponse.json(
        {
          error: "Validation failed",
          errors: ["Добавьте хотя бы одну дату проведения"],
        },
        { status: 400 }
      );
    }
    perf.mark("validate-sessions");

    const nextOccurrenceAt = nextUpcomingSession?.startsAt ?? null;

    if (!existing.slug?.trim() && existing.title?.trim()) {
      await assignActivitySlugIfMissing(id, existing.title.trim());
      perf.mark("slug-pre-tx");
    } else {
      perf.mark("slug-pre-tx");
    }

    if (existing.status !== ContentStatus.PUBLISHED && existing.status !== ContentStatus.PENDING_UPDATE) {
      const classification = classifyPublication({ title: existing.title, description: existing.description, hasFixedSession: true });
      if (classification.type === "OFFER" && classification.confidence === "HIGH") {
        return NextResponse.json({ error: classification.reason + ". Оформите услугу как предложение.", code: "OFFER_CLASSIFICATION_REVIEW_REQUIRED" }, { status: 422 });
      }
    }

    const nextStatus = canPublishContentDirectly(user.role)
      ? ContentStatus.PUBLISHED
      : existing.status === ContentStatus.PUBLISHED
        ? ContentStatus.PENDING_UPDATE
        : ContentStatus.PENDING;

    const { placeId: resolvedPlaceId, placeCreated } = await prisma.$transaction(async (tx) => {
      const quotaBefore = await captureEventBookingQuotaState(tx, id);
      if (!quotaBefore) await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
      const current = await tx.activity.findUnique({where:{id},select:{status:true,updatedAt:true}});
      if (!current || current.status === "DELETED" || current.status !== existing.status) throw new DuplicateEventScopeError();
      const resolved = await resolvePendingLocationOnPublish(
        tx,
        id,
        scheduleJsonForSync,
        user.id,
        existing.businessId ?? null,
      );

      const effectivePlace = resolved.placeId !== null ? await tx.place.findUnique({ where: { id: resolved.placeId }, select: { ownerBusinessId: true } }) : existing.place;
      const duplicateBusinessId = resolveCanonicalActivityBusinessId({ placeId: resolved.placeId ?? existing.placeId, businessId: existing.businessId }, effectivePlace);
      if (duplicateBusinessId && !isPlatformContentStaff(user.role)) {
        const allowed = await tx.businessMember.findFirst({ where: { userId: user.id, businessId: duplicateBusinessId, isActive: true, role: { in: ["OWNER", "MANAGER"] }, business: { operationalStatus: "ACTIVE" } }, select: { id: true } });
        if (!allowed) throw new DuplicateEventScopeError();
      }
      if (duplicateBusinessId) {
        await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${duplicateBusinessId} FOR NO KEY UPDATE`;
      }

      const nextOccurrenceChanged =
        (existing.nextOccurrenceAt?.getTime() ?? null) !== (nextOccurrenceAt?.getTime() ?? null);

      const scheduleChanged =
        stableJsonStringify(existing.scheduleJson) !==
        stableJsonStringify(resolved.updatedScheduleJson as unknown);

      const updateData: Prisma.ActivityUncheckedUpdateInput = {
        status: nextStatus,
        ...deriveEventRequestBookingColumns({
          participationMode: scheduleJsonForSync.participationMode,
          scheduleJson: scheduleJsonForSync,
          current: existing,
          hasBusiness: Boolean(existing.businessId),
        }),
        ...(resolved.placeId !== null ? { placeId: resolved.placeId } : {}),
      };

      if (nextOccurrenceChanged) {
        updateData.nextOccurrenceAt = nextOccurrenceAt;
      }
      if (scheduleChanged) {
        updateData.scheduleJson = resolved.updatedScheduleJson as Prisma.InputJsonValue;
      }

      await tx.activity.update({
        where: { id },
        data: updateData,
      });
      if (duplicateBusinessId) await assertNoDuplicateEventOccurrence(tx, { id, businessId: duplicateBusinessId });
      await assertEventBookingQuotaAfterMutation(tx, id, quotaBefore);

      return { placeId: resolved.placeId, placeCreated: resolved.placeCreated };
    });
    perf.mark("tx-publish");

    if (placeCreated && resolvedPlaceId) {
      runAfterPublishResponse("publish:event", "assign place slug", () =>
        assignSlugOnPublish(resolvedPlaceId),
      );
    }

    const event = await prisma.activity.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        slug: true,
      },
    });
    perf.mark("fetch-result");

    if (event.status === ContentStatus.PUBLISHED && !event.slug) {
      await ensurePublishedActivityHasSlug(event.id);
      perf.mark("slug-ensure-published");
    } else {
      perf.mark("slug-ensure-published");
    }

    // The publication transaction may have dispatched an earlier index job.
    // Queue the final committed status and slug after commit.
    await searchIndexer.upsertActivity(id);

    // Operational alert only for manual business submissions that actually
    // enter moderation. Import/parser pipelines do not use this business route.
    if (
      !isPlatformContentStaff(user.role) &&
      event.status === ContentStatus.PENDING &&
      existing.status !== ContentStatus.PENDING
    ) {
      try {
        await notifyAdminsPublicationSubmitted({
          publicationType: "EVENT",
          publicationId: event.id,
          publicationTitle: event.title,
        });
      } catch (error) {
        console.error("[event-submit] admin moderation notification failed:", error);
      }
    }
    perf.mark("notifications");

    await syncEventHomeStories(event.id);
    const { publicPath } = await revalidateEventMutationPaths(event.id, "publish");
    perf.mark("revalidate");

    await recordBusinessContentActivity(user, "event", event.id);
    perf.mark("response-sent");
    perf.log({
      eventId: event.id,
      status: event.status,
      placeCreated: placeCreated ? 1 : 0,
      sessionSyncRan: sessionSyncRan ? 1 : 0,
    });

    return NextResponse.json({
      success: true,
      event: {
        id: event.id,
        title: event.title,
        status: event.status,
        slug: event.slug ?? null,
        publicPath,
      },
    });
  } catch (error: unknown) {
    if (error instanceof EventBookingQuotaError) {
      perf.log({ quotaExceeded: 1 });
      return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
    }
    perf.log({ error: 1 });
    if (error instanceof DuplicateEventScopeError) return NextResponse.json({ error: "Не удалось подтвердить доступ к бизнесу публикации" }, { status: 403 });
    if (error instanceof DuplicateEventOccurrenceError) {
      return NextResponse.json({ error: error.message, code: "DUPLICATE_EVENT_OCCURRENCE", existingEventId: error.eventId }, { status: 409 });
    }
    console.error("Submit event error:", error);
    return NextResponse.json({ error: "Failed to submit event" }, { status: 500 });
  }
}
