import { prisma } from "@/lib/prisma";
import { activePlanScopeFor } from "@/server/family/familyAccess";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { PUBLIC_REVIEW_KEY } from "@/lib/feedback/reviewTarget";

const PAGE_SIZE = 20;

export type PastPlanEntry = {
  id: string;
  date: string;
  title: string;
  typeLabel: string;
  attendance: "ATTENDED" | "NOT_ATTENDED" | null;
  sentiment: "LIKE" | "NEUTRAL" | "DISLIKE" | null;
  cancelled: boolean;
  /** Звёзды отзыва или визита; у ранних оценок их нет. */
  rating: number | null;
  comment: string | null;
  cover: string | null;
};

/** Family-ACL-filtered history of saved visits, regardless of whether they were rated. */
export async function listPastPlanEntries(input: { userId: string; page: number; oldestFirst?: boolean }): Promise<{
  items: PastPlanEntry[];
  hasNext: boolean;
}> {
  const page = Math.min(50, Math.max(0, Math.trunc(input.page)));
  const order = input.oldestFirst ? "asc" : "desc";
  const rows = await prisma.planItem.findMany({
    where: {
      ...(await activePlanScopeFor(input.userId)),
      date: { lt: getLocalDateKey() },
    },
    orderBy: [{ date: order }, { createdAt: order }, { id: order }],
    skip: page * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      date: true,
      title: true,
      coverImageUrl: true,
      entryType: true,
      activityId: true,
      placeId: true,
      routeId: true,
      articleId: true,
      status: true,
      activity: { select: { title: true, type: true, coverImageUrl: true } },
      place: { select: { title: true } },
    },
  });
  const visible = rows.slice(0, PAGE_SIZE);
  const experiences = visible.length
    ? await prisma.experience.findMany({
        where: { sourcePlanItemId: { in: visible.map((row) => row.id) } },
        select: { sourcePlanItemId: true, userId: true, attendance: true, feedbackSentiment: true, feedbackComment: true, feedbackRating: true, entityId: true },
      })
    : [];
  const reviews = experiences.length
    ? await prisma.feedbackReview.findMany({
        where: { reaction: { userId: input.userId, occurrenceKey: PUBLIC_REVIEW_KEY, targetId: { in: experiences.map((row) => row.entityId) } } },
        select: { rating: true, text: true, reaction: { select: { targetId: true } } },
      })
    : [];
  const reviewByTarget = new Map(reviews.map((row) => [row.reaction.targetId, row]));
  const stateById = new Map(experiences.map((row) => [row.sourcePlanItemId, row]));
  return {
    hasNext: rows.length > PAGE_SIZE,
    items: visible.flatMap((row) => {
      if (!row.date) return [];
      const rated = stateById.get(row.id);
      // Attendance belongs to the shared plan; private feedback belongs to its recorder.
      const ownFeedback = rated?.userId === input.userId ? rated : undefined;
      const review = rated?.attendance === "ATTENDED" ? reviewByTarget.get(rated.entityId) : undefined;
      const typeLabel = row.placeId
        ? "Место"
        : row.activity?.type === "OFFER"
          ? "Предложение"
          : row.activityId || row.entryType === "EVENT"
            ? "Событие"
            : row.routeId ? "Маршрут"
            : row.articleId ? "Статья"
            : row.entryType === "TASK" ? "Заметка" : "Запись";
      return [{
        id: row.id,
        date: row.date,
        title: row.activity?.title || row.place?.title || row.title || "Запись",
        typeLabel,
        attendance: rated?.attendance ?? null,
        sentiment: ownFeedback?.feedbackSentiment ?? null,
        cancelled: row.status === "CANCELLED",
        rating: review?.rating ?? (ownFeedback?.attendance === "ATTENDED" ? ownFeedback.feedbackRating : null),
        comment: review?.text || ownFeedback?.feedbackComment || null,
        cover: row.coverImageUrl || row.activity?.coverImageUrl || null,
      }];
    }),
  };
}
