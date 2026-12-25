import "server-only";

import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { getNotificationSurfaceDefaults, resolveNotificationSettingsSurfaceForType } from "@/lib/notifications/settingsDomain";
import { listEventSessionChangeRecipients } from "./eventSessionChangeRecipients";

const SOURCE = "EVENT_SESSION_CHANGE";
const MAX_PAGES_PER_CRON = 4;
type NoticePageOptions = { familyReads?: boolean; operationId?: string };

function noticeId(operationId: string, userId: string): string {
  return "event-change-" + createHash("sha256").update(JSON.stringify([operationId, userId])).digest("hex").slice(0, 40);
}

function formatInstant(value: Date) {
  const [year, month, day] = getLocalDateKey(value).split("-");
  return `${day}.${month}.${year}, ${formatHHMM(value)}`;
}

/**
 * Durable in-app stage. One journal page per call, no transport in the DB
 * transaction. The journal itself is the queue: no parallel outbox table.
 * Claim by row lock, re-evaluate current ACL, insert deterministic notifications
 * and advance the cursor in the same commit. A failed page leaves its cursor
 * unchanged. Never call this from an untrusted public route.
 *
 * The existing reminders cron calls the bounded runner below. External
 * delivery requires its own safe claim and recipient recheck.
 */
export async function processEventSessionNoticePage(
  db: PrismaClient,
  options: NoticePageOptions = {},
) {
  return db.$transaction(async tx => {
    const operationFilter = options.operationId
      ? Prisma.sql`AND id = ${options.operationId}` : Prisma.empty;
    const claimed = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "EventSessionChange"
      WHERE "noticePhase" IN ('BOOKING', 'PLAN') ${operationFilter}
      ORDER BY "noticeUpdatedAt", id
      LIMIT 1 FOR UPDATE SKIP LOCKED
    `;
    if (!claimed.length) return { processed: false, inserted: 0 };
    const operation = await tx.eventSessionChange.findUniqueOrThrow({ where: { id: claimed[0]!.id } });
    const old = await tx.activitySession.findFirst({
      where: {
        id: operation.oldSessionId, activityId: operation.activityId,
        activity: { type: "EVENT", status: { not: "DELETED" } },
      },
      select: { startsAt: true, withdrawnAt: true, activity: { select: { title: true, businessId: true } } },
    });

    // A prior operation must not generate a notice after the occurrence has
    // been restored, deleted or withdrawn again under a new change.
    if (!old || old.startsAt.getTime() !== operation.oldStartsAt.getTime() ||
        old.withdrawnAt?.getTime() !== operation.oldWithdrawnAt.getTime()) {
      await tx.eventSessionChange.update({ where: { id: operation.id },
        data: { noticePhase: "SUPERSEDED", noticeCursor: null, noticeUpdatedAt: new Date() } });
      return { processed: true, inserted: 0 };
    }

    // If the proposed replacement has itself changed, report only the still
    // true fact (old occurrence unavailable); never propose stale times.
    const replacement = operation.kind === "TRANSFER" && operation.newSessionId && operation.newStartsAt
      ? await tx.activitySession.findFirst({
          where: { id: operation.newSessionId, activityId: operation.activityId,
            withdrawnAt: null, startsAt: { equals: operation.newStartsAt, gt: new Date() } },
          select: { startsAt: true },
        })
      : null;
    const source = operation.noticePhase === "BOOKING" ? "booking" : "plan";
    // Already committed operations remain valid for the original booking
    // tenant. After reassignment, do not discover fresh plan recipients on
    // behalf of the former organizer.
    const reassigned = old.activity.businessId !== operation.businessId;
    if (reassigned && source === "plan") {
      await tx.eventSessionChange.update({ where: { id: operation.id },
        data: { noticePhase: "DONE", noticeCursor: null, noticeUpdatedAt: new Date() } });
      return { processed: true, inserted: 0 };
    }
    const recipients = await listEventSessionChangeRecipients(tx, {
      businessId: operation.businessId, activityId: operation.activityId, sessionId: operation.oldSessionId,
      source, afterId: operation.noticeCursor ?? undefined, familyReads: options.familyReads,
      createdBefore: operation.oldWithdrawnAt, historicalBookingNotice: reassigned && source === "booking",
    });

    const oldLabel = formatInstant(old.startsAt);
    const title = operation.kind === "CANCEL" ? "Сеанс отменён" : "Расписание события изменилось";
    const body = operation.kind === "CANCEL"
      ? `Организатор отменил сеанс «${old.activity.title}» (${oldLabel}). Проверьте свой план и условия записи или покупки у организатора.`
      : replacement
        ? `Сеанс «${old.activity.title}» (${oldLabel}) недоступен. Организатор предложил новое время: ${formatInstant(replacement.startsAt)}. Ваш план и запись автоматически не перенесены.`
        : `Сеанс «${old.activity.title}» (${oldLabel}) недоступен. Уточните актуальное расписание у организатора. Ваш план и запись автоматически не перенесены.`;
    const actionUrl = source === "booking" ? "/me/bookings" : `/me/plan?date=${encodeURIComponent(getLocalDateKey(old.startsAt))}`;
    const defaults = getNotificationSurfaceDefaults(resolveNotificationSettingsSurfaceForType("REMINDER"), "REMINDER");
    const preferences = recipients.userIds.length ? await tx.userNotificationPreference.findMany({
      where: { userId: { in: recipients.userIds }, notificationType: "REMINDER" },
      select: { userId: true, inAppEnabled: true },
    }) : [];
    const overrides = new Map(preferences.map(pref => [pref.userId, pref.inAppEnabled]));
    const enabled = recipients.userIds.filter(userId => overrides.get(userId) ?? defaults.inApp);
    const rows = enabled.map(userId => ({
      id: noticeId(operation.id, userId), userId, audience: "USER" as const, type: "REMINDER" as const,
      title, body, entityType: "EVENT" as const, entityId: operation.activityId,
      actionMode: "PAGE" as const, actionUrl, ctaAction: actionUrl,
      ctaLabel: source === "booking" ? "Мои записи" : "Мой план",
      metadata: { source: SOURCE, operationId: operation.id },
    }));
    let inserted = 0;
    if (rows.length) {
      inserted = (await tx.notification.createMany({ data: rows, skipDuplicates: true })).count;
      await tx.notificationDelivery.createMany({
        data: rows.map(row => ({ notificationId: row.id, userId: row.userId,
          channel: "IN_APP" as const, status: "SENT" as const, sentAt: new Date() })),
        skipDuplicates: true,
      });
    }
    await tx.eventSessionChange.update({
      where: { id: operation.id },
      data: {
        noticePhase: recipients.nextCursor ? operation.noticePhase : source === "booking" ? "PLAN" : "DONE",
        noticeCursor: recipients.nextCursor,
        noticeGuestCount: { increment: recipients.unreachableBookings },
        noticeUpdatedAt: new Date(),
      },
    });
    return { processed: true, inserted };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function runEventSessionChangeNotices(db: PrismaClient, options: NoticePageOptions = {}) {
  let processedPages = 0;
  let inserted = 0;
  while (processedPages < MAX_PAGES_PER_CRON) {
    const page = await processEventSessionNoticePage(db, options);
    if (!page.processed) break;
    processedPages += 1;
    inserted += page.inserted;
  }
  return { processedPages, inserted };
}
