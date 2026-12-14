import type { Notification, NotificationType } from "@prisma/client";
import { isOneTimeNotificationType } from "./notificationDedup.service";

/**
 * Key that suppresses a repeated EMAIL/TELEGRAM send. One-time types are keyed
 * by recipient, type and entity. A party order goes through several different
 * events on one booking request (mostly of type SYSTEM), so party notifications
 * are keyed by their outbox event instead.
 */
export function buildDeliveryDedupeKey(
  notification: Pick<Notification, "userId" | "type" | "entityType" | "entityId" | "metadata">,
  channel: "EMAIL" | "TELEGRAM",
): string | null {
  const metadata = notification.metadata;
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata) &&
      metadata.source === "PARTY_OUTBOX" && typeof metadata.outboxId === "string") {
    return [notification.userId, "PARTY_OUTBOX", metadata.outboxId, channel].join(":");
  }
  if (
    !notification.entityType ||
    !notification.entityId ||
    !isOneTimeNotificationType(notification.type as NotificationType)
  ) {
    return null;
  }

  return [
    notification.userId,
    notification.type,
    notification.entityType,
    notification.entityId,
    channel,
  ].join(":");
}
