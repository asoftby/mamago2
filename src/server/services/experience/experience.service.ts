import { loadReviewableOfferIds } from "@/server/services/feedback/offerReviewAccess";
import { planReviewTarget, REVIEW_TARGET_TYPES, PUBLIC_REVIEW_KEY } from "@/lib/feedback/reviewTarget";
import { canCompleteLegacyPlanComment } from "@/lib/feedback/planFeedbackPolicy";
import {
  ExperienceAttendance,
  ExperienceSentiment,
  Prisma,
  type Experience,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isSameExperienceFeedback, normalizeExperienceFeedbackComment } from "@/lib/experience/feedback";
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import { SubjectSchema, type Subject } from "@/lib/decision/decisionContext";
import { findMostRecentSubjectsSnapshot } from "@/lib/decision/subjects";
import { trackUserEvent } from "@/server/services/analytics/AnalyticsEventService";
import { getActivityCityIdForAnalytics } from "@/lib/analytics/activityCity";
import { activeFamilyUserIds, activePlanScopeFor, NOT_CANCELLED, planScopeFor } from "@/server/family/familyAccess";

export class ExperienceDomainError extends Error {
  constructor(
    public readonly code:
      | "not_found"
      | "not_eligible"
      | "undated_plan_item"
      | "unsupported_entity"
      | "attendance_conflict"
      | "feedback_not_allowed"
      | "feedback_conflict",
    message: string,
  ) {
    super(message);
    this.name = "ExperienceDomainError";
  }
}

const COVER_SELECT = {
  coverImageUrl: true,
  activity: { select: { title: true, coverImageUrl: true } },
  place: { select: { title: true, images: { orderBy: { sortOrder: "asc" as const }, take: 1, select: { url: true } } } },
  offer: { select: { title: true, coverImage: true } },
} as const;

function coverOf(item: {
  coverImageUrl: string | null;
  activity: { coverImageUrl: string | null } | null;
  place: { images: Array<{ url: string }> } | null;
  offer: { coverImage: string | null } | null;
}): string | null {
  return item.activity?.coverImageUrl || item.offer?.coverImage || item.coverImageUrl || item.place?.images[0]?.url || null;
}

export type PendingExperienceCandidate = {
  imageUrl: string | null;
  planItemId: string;
  activityId: string | null;
  entityType: "EVENT" | "PLACE" | "OFFER";
  entityId: string;
  title: string;
  plannedDate: string;
  plannedStartsAt: Date | null;
};

export type ExperienceSummary = ReturnType<typeof serializeExperience> & {
  imageUrl: string | null;
  title: string;
  canCorrectAttendance: boolean;
};

export async function listRecentExperienceSummaries(input: {
  userId: string;
  take?: number;
}): Promise<ExperienceSummary[]> {
  const take = Math.min(3, Math.max(1, input.take ?? 1));
  const scope = await planScopeFor(input.userId);
  // Only the author is prompted for personal feedback; attendance history stays shared.
  const candidates = await prisma.experience.findMany({
    where: { userId: input.userId, entityType: { in: [...REVIEW_TARGET_TYPES] }, attendance: "ATTENDED", feedbackSentiment: null },
    orderBy: { attendanceConfirmedAt: "desc" },
    take: take * 5,
  });
  if (candidates.length === 0) return [];
  const planItems = await prisma.planItem.findMany({
    where: { id: { in: candidates.map((row) => row.sourcePlanItemId) }, ...scope },
    select: { id: true, title: true, ...COVER_SELECT },
  });
  const visibleIds = new Set(planItems.map((item) => item.id));
  const rows = candidates
    .filter((row) => visibleIds.has(row.sourcePlanItemId))
    .slice(0, take);
  if (rows.length === 0) return [];
  const titleByPlanItemId = new Map(
    planItems.map((item) => [item.id, item.activity?.title || item.offer?.title || item.place?.title || item.title || "Посещение"]),
  );
  const coverByPlanItemId = new Map(planItems.map((item) => [item.id, coverOf(item)]));
  return rows.map((row) => ({
    ...serializeExperience(row, input.userId),
    imageUrl: coverByPlanItemId.get(row.sourcePlanItemId) ?? null,
    title: titleByPlanItemId.get(row.sourcePlanItemId) ?? "Посещение",
    canCorrectAttendance: row.userId === input.userId,
  }));
}

export type ExperienceVisit = ReturnType<typeof serializeExperience> & {
  title: string;
  canSubmitPublicReview: boolean;
  canCorrectAttendance: boolean;
  publicReviewStatus?: "PENDING" | "PUBLISHED" | "REJECTED";
  publicReviewRejectionReason?: string | null;
};

/**
 * История посещений для «Где мы были» в модалке «Мой план»: подтверждённые визиты
 * (ATTENDED), новые сверху. Видимость как у listRecentExperienceSummaries —
 * через семейный scope плана (PRIVATE-пункты скрыты).
 */
export async function listAttendedExperienceVisits(input: {
  userId: string;
  take?: number;
}): Promise<ExperienceVisit[]> {
  const take = Math.min(100, Math.max(1, input.take ?? 60));
  const [memberIds, scope] = await Promise.all([
    activeFamilyUserIds(input.userId),
    planScopeFor(input.userId),
  ]);
  const where = { userId: { in: memberIds }, entityType: { in: [...REVIEW_TARGET_TYPES] }, attendance: "ATTENDED" as const };
  const orderBy = [{ plannedDate: "desc" as const }, { attendanceConfirmedAt: "desc" as const }];
  // Видимость плана проверяется после выборки, поэтому читаем страницами, пока не наберём `take`
  // видимых визитов (иначе чужие приватные записи вытесняют ваши из лимита).
  const batchSize = memberIds.length > 1 ? take * 2 : take;
  const MAX_BATCHES = 10;
  const visits: ExperienceVisit[] = [];
  for (let batch = 0; batch < MAX_BATCHES && visits.length < take; batch += 1) {
    const rows = await prisma.experience.findMany({
      where,
      orderBy,
      skip: batch * batchSize,
      take: batchSize,
    });
    if (rows.length === 0) break;
    const planItems = await prisma.planItem.findMany({
      where: { id: { in: rows.map((row) => row.sourcePlanItemId) }, ...scope },
      select: { id: true, title: true, activity: { select: { title: true } }, place: { select: { title: true } }, offer: { select: { title: true } } },
    });
    const titleByPlanItemId = new Map(
      planItems.map((item) => [item.id, item.activity?.title || item.offer?.title || item.place?.title || item.title || "Посещение"]),
    );
    for (const row of rows) {
      if (!titleByPlanItemId.has(row.sourcePlanItemId)) continue;
      visits.push({
        ...serializeExperience(row, input.userId),
        title: titleByPlanItemId.get(row.sourcePlanItemId) ?? "Посещение",
        canSubmitPublicReview: row.userId === input.userId,
        canCorrectAttendance: row.userId === input.userId,
      });
      if (visits.length >= take) break;
    }
    if (rows.length < batchSize) break;
  }
  const own = visits.filter(visit => visit.canSubmitPublicReview);
  if (own.length) {
    const reviews = await prisma.feedbackReview.findMany({
      where: { publicationConsentAt: { not: null }, rating: { gte: 1, lte: 5 }, reaction: { userId: input.userId, occurrenceKey: PUBLIC_REVIEW_KEY, OR: own.map(v => ({ targetType: v.entityType, targetId: v.entityId })) } },
      select: { status: true, rejectionReason: true, reaction: { select: { targetType: true, targetId: true } } },
    });
    const byTarget = new Map(reviews.map(review => [`${review.reaction.targetType}:${review.reaction.targetId}`, review]));
    for (const visit of own) {
      const review = byTarget.get(`${visit.entityType}:${visit.entityId}`);
      if (review && review.status !== "DRAFT") {
        visit.publicReviewStatus = review.status;
        visit.publicReviewRejectionReason = review.rejectionReason;
      }
    }
  }
  // Отзыв о предложении пишет только родитель с подтверждённой заявкой; уже написанный остаётся виден.
  const unwritten = own.filter(visit => visit.entityType === "OFFER" && !visit.publicReviewStatus);
  const reviewable = await loadReviewableOfferIds(input.userId, unwritten.map(visit => visit.entityId));
  for (const visit of unwritten) if (!reviewable.has(visit.entityId)) visit.canSubmitPublicReview = false;
  return visits;
}

type TelemetryContext = {
  sessionId?: string | null;
};

function safeSubjects(value: Prisma.JsonValue | null): Subject[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const parsed = SubjectSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
}

function metaRecord(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function listPendingExperienceCandidates(input: {
  userId: string;
  today?: string;
  lookbackDays?: number;
  take?: number;
}): Promise<PendingExperienceCandidate[]> {
  const today = input.today ?? getLocalDateKey();
  const lookbackDays = Math.min(30, Math.max(1, input.lookbackDays ?? 14));
  const take = Math.min(3, Math.max(1, input.take ?? 3));
  const oldestDate = addDaysLocal(today, -lookbackDays);

  const candidates: PendingExperienceCandidate[] = [];
  const pageSize = 12;
  let cursor: string | undefined;

  // The date range is the hard bound. Page through it until `take` PENDING
  // rows are found; never truncate the raw PlanItem pool before excluding
  // completed occurrences.
  const poolScope = await activePlanScopeFor(input.userId);
  while (candidates.length < take) {
    const pool = await prisma.planItem.findMany({
      where: {
        AND: [poolScope, { OR: [{ activityId: { not: null } }, { offerId: { not: null } }, { placeId: { not: null } }] }],
        date: { gte: oldestDate, lt: today },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: pageSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        activityId: true, placeId: true, offerId: true,
        date: true,
        startsAt: true,
        title: true,
        ...COVER_SELECT,
      },
    });
    if (pool.length === 0) break;
    cursor = pool.at(-1)?.id;

    const existing = await prisma.experience.findMany({
      where: { sourcePlanItemId: { in: pool.map((item) => item.id) } },
      select: { sourcePlanItemId: true },
    });
    const completed = new Set(existing.map((item) => item.sourcePlanItemId));
    for (const item of pool) {
      const target = planReviewTarget(item);
      if (!target || item.date === null || completed.has(item.id)) continue;
      candidates.push({
        planItemId: item.id,
        imageUrl: coverOf(item),
        activityId: item.activityId,
        entityType: target.type,
        entityId: target.id,
        title: item.activity?.title || item.offer?.title || item.place?.title || item.title || "Посещение",
        plannedDate: item.date,
        plannedStartsAt: item.startsAt,
      });
      if (candidates.length === take) break;
    }
    if (pool.length < pageSize) break;
  }
  return candidates;
}

export async function resolveExperienceOrigin(input: {
  userId: string;
  planItemId: string;
  activityId: string;
}): Promise<{
  decisionId: string;
  exposureId: string;
  anonymousId: string | null;
  sessionId: string | null;
} | null> {
  const events = await prisma.userEvent.findMany({
    where: {
      userId: input.userId,
      eventType: "PLAN_ADD",
      entityType: "EVENT",
      entityId: input.activityId,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { decisionId: true, anonymousId: true, sessionId: true, meta: true },
  });

  for (const event of events) {
    const meta = metaRecord(event.meta);
    if (meta?.planItemId !== input.planItemId) continue;
    const exposureId =
      typeof meta.recommendationExposureId === "string"
        ? meta.recommendationExposureId.trim()
        : "";
    if (!exposureId || !event.decisionId) return null;
    // The authenticated PLAN_ADD is canonical historical proof: its
    // decisionId/meta pair was written only after server-side verification.
    // Re-check immutable exposure/entity/run consistency without imposing the
    // current actor on a guest-owned historical RecommendationRun.
    const verified = await prisma.recommendationExposure.findFirst({
      where: {
        id: exposureId,
        runId: event.decisionId,
        entityType: "EVENT",
        entityId: input.activityId,
      },
      select: { id: true, runId: true },
    });
    if (!verified) return null;
    return {
      decisionId: verified.runId,
      exposureId: verified.id,
      anonymousId: event.anonymousId,
      sessionId: event.sessionId,
    };
  }
  return null;
}

async function hasExperienceEvent(input: {
  userId: string;
  experienceId: string;
  entityId: string;
  eventType: "ATTENDED" | "EXPERIENCE_FEEDBACK";
  entityType: Experience["entityType"];
}): Promise<boolean> {
  const events = await prisma.userEvent.findMany({
    where: {
      userId: input.userId,
      eventType: input.eventType,
      entityType: input.entityType,
      entityId: input.entityId,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { meta: true },
  });
  return events.some((event) => metaRecord(event.meta)?.experienceId === input.experienceId);
}

async function ensureExperienceTelemetry(
  experience: Experience,
  eventType: "ATTENDED" | "EXPERIENCE_FEEDBACK",
  context: TelemetryContext,
): Promise<void> {
  if (
    await hasExperienceEvent({
      userId: experience.userId,
      experienceId: experience.id,
      entityId: experience.entityId,
      entityType: experience.entityType,
      eventType,
    })
  ) {
    return;
  }

  const subjects = safeSubjects(experience.subjects);
  const origin = experience.entityType === "EVENT" && experience.sourceExposureId
    ? await resolveExperienceOrigin({
        userId: experience.userId,
        planItemId: experience.sourcePlanItemId,
        activityId: experience.entityId,
      })
    : null;
  const recommendationMeta = experience.sourceExposureId
    ? {
        source: "recommendation" as const,
        recommendationExposureId: experience.sourceExposureId,
      }
    : { source: "plan" as const };
  await trackUserEvent({
    idempotencyKey: `experience:${experience.id}:${eventType.toLowerCase()}`,
    userId: experience.userId,
    sessionId: origin?.sessionId ?? context.sessionId ?? null,
    anonymousId: origin?.anonymousId ?? null,
    eventType,
    entityType: experience.entityType,
    entityId: experience.entityId,
    vertical: "CITY",
    cityId: experience.entityType === "EVENT" ? await getActivityCityIdForAnalytics(experience.entityId) : null,
    meta: {
      ...recommendationMeta,
      experienceId: experience.id,
      planItemId: experience.sourcePlanItemId,
      plannedDate: experience.plannedDate,
      experienceSource: "plan_check_in",
      subjects,
      decisionContextVersion: 1,
      ...(eventType === "EXPERIENCE_FEEDBACK"
        ? { sentiment: experience.feedbackSentiment }
        : {}),
    },
  });
}

function assertSameAttendance(
  existing: Experience,
  attendance: ExperienceAttendance,
): Experience {
  if (existing.attendance !== attendance) {
    throw new ExperienceDomainError(
      "attendance_conflict",
      "Attendance has already been confirmed and cannot be changed",
    );
  }
  return existing;
}

export async function confirmPlanExperience(input: {
  userId: string;
  planItemId: string;
  attendance: ExperienceAttendance;
  today?: string;
  sessionId?: string | null;
}): Promise<Experience> {
  const today = input.today ?? getLocalDateKey();
  const existing = await prisma.experience.findUnique({
    where: { sourcePlanItemId: input.planItemId },
  });
  const scope = await planScopeFor(input.userId);
  if (existing) {
    if (existing.userId !== input.userId) {
      // Another adult recorded it: accessible only if the plan item is visible to us.
      const visible = await prisma.planItem.findFirst({
        where: { id: input.planItemId, ...scope },
        select: { id: true },
      });
      if (!visible) throw new ExperienceDomainError("not_found", "Plan item not found");
    }
    assertSameAttendance(existing, input.attendance);
    if (existing.attendance === "ATTENDED") {
      await ensureExperienceTelemetry(existing, "ATTENDED", input);
    }
    return existing;
  }

  const planItem = await prisma.planItem.findFirst({
    where: { id: input.planItemId, ...scope, ...NOT_CANCELLED },
    select: { id: true, userId: true, activityId: true, placeId: true, offerId: true, date: true, startsAt: true },
  });
  if (!planItem) throw new ExperienceDomainError("not_found", "Plan item not found");
  const target = planReviewTarget(planItem);
  if (!target) throw new ExperienceDomainError("unsupported_entity", "Only catalog visit items are supported");
  if (planItem.date === null) {
    throw new ExperienceDomainError(
      "undated_plan_item",
      "Undated plan item cannot be confirmed as attended",
    );
  }
  if (planItem.date >= today) {
    throw new ExperienceDomainError("not_eligible", "Event is not eligible for check-in yet");
  }

  const [subjects, origin] = await Promise.all([
    findMostRecentSubjectsSnapshot({
      userId: input.userId,
      entityType: target.type,
      entityId: target.id,
      planItemId: planItem.id,
      currentDate: planItem.date,
    }),
    target.type === "EVENT" ? resolveExperienceOrigin({
      userId: input.userId,
      planItemId: planItem.id,
      activityId: target.id,
    }) : Promise.resolve(null),
  ]);

  let experience: Experience;
  try {
    experience = await prisma.experience.create({
      data: {
        userId: input.userId,
        sourcePlanItemId: planItem.id,
        entityType: target.type,
        entityId: target.id,
        plannedDate: planItem.date,
        plannedStartsAt: planItem.startsAt,
        attendance: input.attendance,
        attendanceConfirmedAt: new Date(),
        subjects: subjects.length > 0 ? subjects : Prisma.JsonNull,
        sourceDecisionId: origin?.decisionId ?? null,
        sourceExposureId: origin?.exposureId ?? null,
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
      throw error;
    }
    const concurrent = await prisma.experience.findUnique({
      where: { sourcePlanItemId: planItem.id },
    });
    if (!concurrent) throw error;
    if (concurrent.userId !== input.userId) {
      const visible = await prisma.planItem.findFirst({
        where: { id: planItem.id, ...scope },
        select: { id: true },
      });
      if (!visible) throw error;
    }
    experience = assertSameAttendance(concurrent, input.attendance);
  }

  if (experience.attendance === "ATTENDED") {
    await ensureExperienceTelemetry(experience, "ATTENDED", input);
  }
  return experience;
}

/**
 * Correct an accidentally confirmed visit before any rating is submitted.
 * Only the adult who recorded attendance may change it, and the underlying
 * plan item must still be in their accessible family scope.
 */
export async function correctUnratedExperienceAttendance(input: {
  userId: string;
  experienceId: string;
}): Promise<Experience> {
  const existing = await prisma.experience.findFirst({
    where: { id: input.experienceId, userId: input.userId },
  });
  if (!existing) throw new ExperienceDomainError("not_found", "Experience not found");

  const visible = await prisma.planItem.findFirst({
    where: { id: existing.sourcePlanItemId, ...(await planScopeFor(input.userId)) },
    select: { id: true },
  });
  if (!visible) throw new ExperienceDomainError("not_found", "Plan item not found");

  if (existing.attendance === "NOT_ATTENDED") return existing;
  if (existing.feedbackSentiment !== null || existing.feedbackAt !== null) {
    throw new ExperienceDomainError("attendance_conflict", "A rated visit cannot be corrected");
  }

  const updated = await prisma.experience.updateMany({
    where: {
      id: existing.id,
      userId: input.userId,
      attendance: "ATTENDED",
      feedbackSentiment: null,
      feedbackAt: null,
    },
    data: { attendance: "NOT_ATTENDED" },
  });
  const current = await prisma.experience.findUniqueOrThrow({
    where: { id: existing.id },
  });
  if (updated.count === 0 && current.attendance !== "NOT_ATTENDED") {
    throw new ExperienceDomainError("attendance_conflict", "Attendance changed concurrently");
  }
  if (updated.count > 0) {
    // Immutable event history: do not erase the original ATTENDED event.
    // Recommendation affinity ignores corrected outcomes and also re-checks
    // the authoritative Experience state in case telemetry is unavailable.
    await trackUserEvent({
      idempotencyKey: `experience:${existing.id}:attendance_corrected`,
      userId: input.userId,
      eventType: "ATTENDANCE_CORRECTED",
      entityType: existing.entityType,
      entityId: existing.entityId,
      vertical: "CITY",
      meta: {
        source: "plan",
        experienceId: existing.id,
        planItemId: existing.sourcePlanItemId,
        previousAttendance: "ATTENDED",
        attendance: "NOT_ATTENDED",
        subjects: safeSubjects(existing.subjects),
        decisionContextVersion: 1,
      },
    });
  }
  return current;
}

export async function submitExperienceFeedback(input: {
  userId: string;
  experienceId: string;
  sentiment: ExperienceSentiment;
  /** Звёзды, которыми поставлена оценка. */
  rating?: number | null;
  comment?: string | null;
  sessionId?: string | null;
  /** Feedback v1 only: support revising personal reactions. */
  allowEditing?: boolean;
  /** Legacy flow: allow the owner to attach the first text comment to an existing emoji. */
  allowCommentCompletion?: boolean;
}): Promise<Experience> {
  const comment = normalizeExperienceFeedbackComment(input.comment);
  const existing = await prisma.experience.findFirst({ where: { id: input.experienceId, userId: input.userId } });
  if (!existing) throw new ExperienceDomainError("not_found", "Experience not found");
  if (existing.attendance !== "ATTENDED") {
    throw new ExperienceDomainError("feedback_not_allowed", "Feedback requires attended experience");
  }
  const nextComment = input.allowEditing && !comment ? existing.feedbackComment : comment;
  const canCompleteComment = Boolean(input.allowCommentCompletion && canCompleteLegacyPlanComment({
    requesterId: input.userId,
    ownerId: existing.userId,
    savedSentiment: existing.feedbackSentiment,
    newSentiment: input.sentiment,
    savedComment: existing.feedbackComment,
    newComment: comment,
  }));
  const canEdit = input.allowEditing || canCompleteComment;
  if (existing.feedbackSentiment && !isSameExperienceFeedback(existing, { sentiment: input.sentiment, comment: nextComment }) && !canEdit) {
    throw new ExperienceDomainError("feedback_conflict", "Feedback has already been submitted");
  }

  let experience = existing;
  const stars = input.rating ? { feedbackRating: input.rating } : {};
  if (!existing.feedbackSentiment) {
    const updated = await prisma.experience.updateMany({
      where: { id: existing.id, attendance: "ATTENDED", feedbackSentiment: null },
      data: { feedbackSentiment: input.sentiment, ...stars, feedbackComment: nextComment, feedbackAt: new Date() },
    });
    experience = await prisma.experience.findUniqueOrThrow({ where: { id: existing.id } });
    if (updated.count === 0 && experience.attendance !== "ATTENDED") {
      throw new ExperienceDomainError("feedback_not_allowed", "Attendance was corrected before feedback");
    }
    if (updated.count === 0 && !isSameExperienceFeedback(experience, { sentiment: input.sentiment, comment: nextComment })) {
      throw new ExperienceDomainError("feedback_conflict", "Feedback has already been submitted");
    }
  } else if (canEdit && (!isSameExperienceFeedback(existing, { sentiment: input.sentiment, comment: nextComment }) ||
    (input.rating != null && input.rating !== existing.feedbackRating))) {
    const updated = await prisma.experience.updateMany({
      where: { id: existing.id, feedbackSentiment: existing.feedbackSentiment, feedbackComment: existing.feedbackComment },
      data: { feedbackSentiment: input.sentiment, ...stars, feedbackComment: nextComment, feedbackAt: new Date() },
    });
    experience = await prisma.experience.findUniqueOrThrow({ where: { id: existing.id } });
    if (updated.count === 0 && !isSameExperienceFeedback(experience, { sentiment: input.sentiment, comment: nextComment })) {
      throw new ExperienceDomainError("feedback_conflict", "Feedback was edited concurrently");
    }
  }
  await ensureExperienceTelemetry(experience, "EXPERIENCE_FEEDBACK", input);
  return experience;
}

export function serializeExperience(experience: Experience, viewerId: string) {
  const own = viewerId === experience.userId;
  return {
    id: experience.id,
    planItemId: experience.sourcePlanItemId,
    entityType: experience.entityType,
    entityId: experience.entityId,
    plannedDate: experience.plannedDate,
    plannedStartsAt: experience.plannedStartsAt?.toISOString() ?? null,
    attendance: experience.attendance,
    attendanceConfirmedAt: experience.attendanceConfirmedAt.toISOString(),
    feedbackSentiment: own ? experience.feedbackSentiment : null,
    feedbackComment: own ? experience.feedbackComment : null,
    feedbackAt: own ? experience.feedbackAt?.toISOString() ?? null : null,
  };
}
