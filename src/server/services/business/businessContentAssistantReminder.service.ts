import "server-only";
import prisma from "@/lib/prisma";
import { getBusinessTelegramConfig } from "@/server/config/businessTelegram.config";
import { getActiveBusinessTelegramRecipient, businessTelegramDeliveryEnabled } from "@/server/services/telegram/businessTelegramDelivery.service";
import { getEffectiveNotificationChannelsForType } from "@/server/services/notificationSettings.service";
import { createNotification } from "@/server/services/notification.service";
import { getBusinessContentAssistant } from "./businessContentAssistant.service";
import { contentAssistantReminderDueAt, isContentAssistantReminderWindow, shouldSendContentAssistantReminder } from "@/lib/business/contentAssistantReminderPolicy";
import { groupContentRecommendations } from "@/lib/business/contentAssistant";

const CHECK_LIMIT = 10;
const INIT_LIMIT = 100;
const TYPE = "BUSINESS_CONTENT_ASSISTANT" as const;

export async function runBusinessContentAssistantReminders(now = new Date()) {
  const result = { initialized: 0, checked: 0, attempted: 0, errors: 0 };
  // Explicit opt-in; no live sends until DEV acceptance and a deliberate rollout.
  if (process.env.BUSINESS_CONTENT_ASSISTANT_TELEGRAM_ENABLED !== "true"
    || !businessTelegramDeliveryEnabled() || !isContentAssistantReminderWindow(now)) return result;
  const config = getBusinessTelegramConfig();
  if (!config.configured) return result;

  // Bounded initialization of connected owners only. Existing businesses get a
  // fresh three-day grace period instead of a mass reminder at feature launch.
  const uninitialized = await prisma.$queryRaw<Array<{ businessId: string }>>`
    SELECT b.id AS "businessId"
    FROM "BusinessTelegramConnection" c
    JOIN "Business" b ON b.id = c."businessId" AND b."ownerUserId" = c."userId"
    LEFT JOIN "BusinessContentAssistantState" s ON s."businessId" = b.id
    WHERE c."environment"::text = ${config.environment}
      AND c."isActive" AND c."botUsername" = ${config.botUsername}
      AND b."verificationStatus" = 'APPROVED' AND b."operationalStatus" = 'ACTIVE'
      AND s."businessId" IS NULL
    ORDER BY b.id LIMIT ${INIT_LIMIT}
  `;
  if (uninitialized.length) {
    result.initialized = (await prisma.businessContentAssistantState.createMany({
      data: uninitialized.map(({ businessId }) => ({
        businessId, activityCheckedAt: now, nextCheckAt: contentAssistantReminderDueAt(now, 0),
      })),
      skipDuplicates: true,
    })).count;
  }

  const due = await prisma.businessContentAssistantState.findMany({
    where: { nextCheckAt: { lte: now }, business: {
      verificationStatus: "APPROVED", operationalStatus: "ACTIVE",
    } },
    orderBy: [{ nextCheckAt: "asc" }, { businessId: "asc" }],
    take: CHECK_LIMIT,
    include: { business: { select: { ownerUserId: true } } },
  });
  for (const state of due) {
    result.checked++;
    try {
      const userId = state.business.ownerUserId;
      const advance = async (count: number, delayCount = count) =>
        prisma.businessContentAssistantState.updateMany({
          where: { businessId: state.businessId, nextCheckAt: state.nextCheckAt,
            activityCheckedAt: state.activityCheckedAt },
          data: { sentCount: count, activityCheckedAt: now,
            nextCheckAt: contentAssistantReminderDueAt(now, delayCount) },
        });

      const recipient = await getActiveBusinessTelegramRecipient(userId, state.businessId);
      const preferences = await getEffectiveNotificationChannelsForType({ userId, notificationType: TYPE });
      if (!recipient || !preferences.TELEGRAM) {
        await advance(0, 3);
        continue;
      }

      const snapshot = await getBusinessContentAssistant(state.businessId, now);
      if (!shouldSendContentAssistantReminder({
        now, nextDueAt: state.nextCheckAt, hasRecommendations: snapshot.recommendations.length > 0,
        hasContentActivity: false, telegramEnabled: true,
      })) {
        await advance(0, 1);
        continue;
      }

      // Claim the schedule before dispatch. Concurrent cron invocations cannot
      // both send. On transport errors, prefer skipping a low-priority reminder
      // to risking duplicate sends; a future due check recomputes content.
      const claimed = await advance(Math.min(state.sentCount + 1, 3));
      if (!claimed.count) continue;
      // A partner edit resets the schedule and invalidates this claim.
      const current = await prisma.businessContentAssistantState.findUnique({
        where: { businessId: state.businessId },
      });
      if (!current || current.activityCheckedAt.getTime() !== now.getTime()
        || current.sentCount !== Math.min(state.sentCount + 1, 3)
        || current.nextCheckAt.getTime() !== contentAssistantReminderDueAt(now, current.sentCount).getTime()) continue;

      const lines = groupContentRecommendations(snapshot.recommendations)
        .map((group) => "• " + group.title + " — " + group.publications.length);
      const body = [
        "Нашёл несколько возможностей сделать ваши публикации полезнее для посетителей.",
        ...lines,
        ...(snapshot.hasMore ? ["Есть и другие рекомендации в кабинете."] : []),
        "Подробная информация помогает семьям принять решение о посещении.",
      ].join("\n");
      await createNotification({
        userId, type: TYPE, audience: "BUSINESS", entityType: "BUSINESS", entityId: state.businessId,
        title: "Помощник mamaGo", body, ctaLabel: "Посмотреть рекомендации",
        ctaAction: "/business/dashboard#assistant", waitForDelivery: true,
        metadata: { assistantInAppEnabled: preferences.IN_APP },
      });
      result.attempted++;
    } catch (error) {
      result.errors++;
      console.error("[business-content-assistant] reminder failed", state.businessId, error);
    }
  }
  return result;
}
