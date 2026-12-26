import "server-only";
import { DirectActorType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { countUnansweredPlaceReviews } from "@/server/services/feedback/businessPlaceReviews.service";

export async function countBusinessMenuBadges(businessId: string) {
  const [messages, reviews] = await Promise.all([
    // Обращения, где есть непрочитанное сообщение клиента.
    prisma.directThread.count({
      where: { businessId, messages: { some: { senderType: DirectActorType.CUSTOMER, readAt: null } } },
    }),
    countUnansweredPlaceReviews(businessId),
  ]);
  return { messages, reviews };
}
