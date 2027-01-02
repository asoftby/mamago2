import prisma from "@/lib/prisma";
import { moderatedPublicReviewWhere } from "@/lib/admin/getReviewsPendingCount";
import { maskPhoneForDisplay } from "@/lib/phone/display";

export type ReviewAuthor = {
  id: string;
  name: string;
  phone: string | null;
  status: string;
  reviews: number;
  rejected: number;
  warnings: number;
};

/** Кто написал — только для модератора; на сайте отзыв остаётся без имени. Один запрос на страницу списка. */
export async function reviewAuthors(userIds: Array<string | null>): Promise<Map<string, ReviewAuthor>> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      displayName: true,
      phoneE164: true,
      status: true,
      _count: { select: { moderationActions: { where: { actionType: "WARN" } } } },
      feedbackReactions: {
        where: { review: { is: moderatedPublicReviewWhere } },
        select: { review: { select: { status: true } } },
      },
    },
  });
  return new Map(users.map((user) => {
    // Черновик автор ещё не отправил на проверку.
    const statuses = user.feedbackReactions.map((reaction) => reaction.review?.status).filter((status) => status && status !== "DRAFT");
    return [user.id, {
      id: user.id,
      name: user.displayName?.trim() || "Без имени",
      phone: user.phoneE164 ? maskPhoneForDisplay(user.phoneE164) : null,
      status: user.status,
      reviews: statuses.length,
      rejected: statuses.filter((status) => status === "REJECTED").length,
      warnings: user._count.moderationActions,
    }];
  }));
}
