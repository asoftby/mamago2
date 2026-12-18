import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { standardResponseDeadline } from "@/lib/booking/standardResponseDeadline";
import { activePlanScopeFor } from "@/server/family/familyAccess";
import { lockPlanItemForBooking } from "@/server/family/planBooking.service";
import { getBusinessBookingDecisionAvailability } from "../booking/bookingDecisionAvailability.service";
import { getNotificationSurfaceDefaults, resolveNotificationSettingsSurfaceForType } from "@/lib/notifications/settingsDomain";
import { EventSessionChangeError } from "./eventSessionChange.service";
import { sessionChangeScope } from "./eventSessionChangeRecipients";

export function sessionReplyId(operationId: string, bookingId: string) {
  return "session-reply-" + createHash("sha256").update(JSON.stringify([operationId, bookingId])).digest("hex");
}

export async function answerSessionTransfer(db: PrismaClient, input: {
  userId: string; bookingId: string; operationId: string; accept: boolean;
}) {
  const { userId, bookingId, operationId, accept } = input;
  const id = sessionReplyId(operationId, bookingId);
  return db.$transaction(async tx => {
    const op = await tx.eventSessionChange.findUnique({ where: { id: operationId } });
    if (!op || op.kind !== "TRANSFER" || !op.newSessionId || !op.newStartsAt) throw new EventSessionChangeError("STALE");
    const { activityId, businessId } = op;
    await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${activityId} AND "businessId" = ${businessId} FOR UPDATE`;
    const booking = await tx.bookingRequest.findFirst({
      where: { id: bookingId, userId, businessId, activityId, kind: "STANDARD", publicationType: "EVENT",
        user: { status: "ACTIVE", deletedAt: null }, createdAt: { lte: op.oldWithdrawnAt } },
      select: { source: true, customerPhone: true, selectedSessionId: true, planItemId: true, status: true, responseDueAt: true, holdUntil: true,
        requestNumber: true, startsAt: true, endsAt: true, business: { select: { ownerUserId: true } } },
    });
    if (!booking) throw new EventSessionChangeError("FORBIDDEN");
    const prior = await tx.bookingActivity.findUnique({ where: { id } });
    if (prior) {
      if (prior.actorId !== userId || (prior.payload as Prisma.JsonObject)?.accept !== accept)
        throw new EventSessionChangeError("KEY_REUSED");
      return { replay: true };
    }
    const now = new Date();
    if (booking.selectedSessionId !== op.oldSessionId || !["NEW", "CONFIRMED"].includes(booking.status) ||
        op.newStartsAt <= now || op.noticePhase === "SUPERSEDED" ||
        (booking.status === "NEW" && ((booking.responseDueAt && booking.responseDueAt <= now) ||
          (booking.holdUntil && booking.holdUntil <= now)))) throw new EventSessionChangeError("STALE");
    const activity = await tx.activity.findFirst({
      where: { id: activityId, ...sessionChangeScope(businessId), status: { in: ["PUBLISHED", "PENDING_UPDATE"] },
        business: { operationalStatus: "ACTIVE" }, AND: [
          { sessions: { some: { id: op.oldSessionId, startsAt: op.oldStartsAt, withdrawnAt: op.oldWithdrawnAt } } },
          { sessions: { some: { id: op.newSessionId, startsAt: op.newStartsAt, withdrawnAt: null, OR: [{ isSaleOpen: true }, { isSaleOpen: null }] } } },
        ] },
      select: { bookingMode: true },
    });
    if (!activity) throw new EventSessionChangeError("STALE");
    if (accept) {
      if (activity.bookingMode !== "USE_PUBLICATION_SLOTS" || booking.startsAt || booking.endsAt)
        throw new EventSessionChangeError("UNSUPPORTED");
      const date = getLocalDateKey(op.newStartsAt);
      // Mirror event booking creation under the same Activity lock, including
      // legacy requests that only carry the local date and time.
      const duplicate = await tx.bookingRequest.findFirst({
        where: {
          id: { not: bookingId }, activityId, publicationType: "EVENT",
          status: { in: ["NEW", "CONFIRMED"] }, customerPhone: booking.customerPhone,
          OR: [
            { session: { startsAt: { gte: op.newStartsAt, lt: new Date(op.newStartsAt.getTime() + 60_000) } } },
            { requestedDate: new Date(date), requestedTime: formatHHMM(op.newStartsAt) },
          ],
        },
        select: { id: true },
      });
      if (duplicate) throw new EventSessionChangeError("INVALID_CHANGE");
      if (booking.planItemId) {
        const planItemId = booking.planItemId;
        if (!await lockPlanItemForBooking(tx, planItemId)) throw new EventSessionChangeError("STALE");
        const moved = await tx.planItem.updateMany({
          where: { id: planItemId, AND: [await activePlanScopeFor(userId, tx)], activityId, startsAt: op.oldStartsAt, date: getLocalDateKey(op.oldStartsAt),
            source: "CATALOG", status: "CONFIRMED", cancelledAt: null, recurrenceSeriesId: null,
            externalParticipation: null, OR: [{ familyId: null }, { family: { archivedAt: null,
              memberships: { some: { userId, leftAt: null } } } }],
            bookingRequests: { none: { id: { not: bookingId }, status: { in: ["NEW", "CONFIRMED", "COMPLETED"] } } } },
          data: { date, startsAt: op.newStartsAt, endsAt: null, arriveAt: null },
        });
        if (moved.count !== 1) throw new EventSessionChangeError("STALE");
      }
      // Same rule as initialResponseDeadline for a newly accepted time.
      const refreshDeadline = booking.status === "NEW" && booking.source !== "MANUAL";
      const deadline = refreshDeadline ? standardResponseDeadline(now, op.newStartsAt) : null;
      const changed = await tx.bookingRequest.updateMany({
        where: { id: bookingId, selectedSessionId: op.oldSessionId, status: booking.status, userId, planItemId: booking.planItemId },
        data: { selectedSessionId: op.newSessionId,
          ...(refreshDeadline ? { responseDueAt: deadline && deadline > now ? deadline : null } : {}),
          requestedDate: new Date(date),
          requestedTime: formatHHMM(op.newStartsAt), lastActivityAt: now },
      });
      if (changed.count !== 1) throw new EventSessionChangeError("STALE");
      // Count this request in its new slot, inside the same locked transaction.
      const seats = await getBusinessBookingDecisionAvailability(tx, bookingId, businessId, now,
        { transferConfirmedEvent: booking.status === "CONFIRMED" });
      if (!seats?.canConfirm) throw new EventSessionChangeError("INVALID_CHANGE");
    }
    const comment = accept ? "Клиент согласился на перенос сеанса" : "Клиент отказался от переноса сеанса";
    await tx.bookingActivity.create({ data: {
      id, bookingId, actorId: userId, actorType: "CUSTOMER", type: "COMMENT_ADDED",
      payload: { comment, operationId, accept, oldSessionId: op.oldSessionId, newSessionId: op.newSessionId },
    } });
    const owner = booking.business.ownerUserId;
    const type = "BOOKING_NEEDS_ATTENTION";
    const defaults = getNotificationSurfaceDefaults(resolveNotificationSettingsSurfaceForType(type), type);
    const preference = await tx.userNotificationPreference.findFirst({
      where: { userId: owner, notificationType: type }, select: { inAppEnabled: true },
    });
    if (preference?.inAppEnabled ?? defaults.inApp) {
      const url = "/business/bookings?id=" + encodeURIComponent(bookingId);
      const note = await tx.notification.create({ data: {
        userId: owner, audience: "BUSINESS", type, title: "Ответ по записи № " + booking.requestNumber,
        body: comment, entityType: "BOOKING", entityId: bookingId, actionMode: "PAGE",
        actionUrl: url, ctaAction: url, ctaLabel: "Открыть запись",
      }, select: { id: true } });
      await tx.notificationDelivery.create({ data: {
        notificationId: note.id, userId: owner, channel: "IN_APP", status: "SENT", sentAt: now,
      } });
    }
    return { replay: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
