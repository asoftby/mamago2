import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { heldPartyOutboxEventTypes } from "./partyOutbox.logic";

/**
 * Privacy-safe monitoring only. Outbox SENT does not imply Telegram SENT.
 * Ambiguous PENDING deliveries must be reconciled, not automatically resent.
 */
export async function getPartyDeliveryHealth(
  now = new Date(),
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const staleBefore = new Date(now.getTime() - 10 * 60_000);
  const partyNotifications: Prisma.NotificationDeliveryWhereInput = {
    notification: { is: { metadata: { path: ["source"], equals: "PARTY_OUTBOX" } } },
    channel: { in: ["EMAIL", "TELEGRAM"] },
  };
  const outboxStaleBefore = new Date(now.getTime() - 15 * 60_000);
  const held = heldPartyOutboxEventTypes(env);
  const [exhaustedOutbox, failedChannels, stalePendingChannels, heldOutbox, stalePendingOutbox] = await Promise.all([
    prisma.partyOutbox.count({ where: { status: "FAILED", attempts: { gte: 5 } } }),
    prisma.notificationDelivery.count({
      where: { AND: [partyNotifications, { status: "FAILED" }] },
    }),
    prisma.notificationDelivery.count({
      where: { AND: [partyNotifications, { status: "PENDING", createdAt: { lt: staleBefore } }] },
    }),
    // Business events withheld because BUSINESS_BOOKINGS_INBOX_UI is off (LX-02):
    // a performer never learns about the request, so this must alert.
    held.length
      ? prisma.partyOutbox.count({ where: { status: "PENDING", eventType: { in: held }, createdAt: { lt: outboxStaleBefore } } })
      : Promise.resolve(0),
    // Dispatch not running (scheduler missing or failing).
    prisma.partyOutbox.count({
      where: { status: "PENDING", attempts: 0, createdAt: { lt: outboxStaleBefore },
        ...(held.length ? { eventType: { notIn: held } } : {}) },
    }),
  ]);
  return {
    exhaustedOutbox,
    failedChannels,
    stalePendingChannels,
    heldOutbox,
    stalePendingOutbox,
    requiresAttention: exhaustedOutbox > 0 || failedChannels > 0 || stalePendingChannels > 0 ||
      heldOutbox > 0 || stalePendingOutbox > 0,
  };
}

/**
 * Turn abandoned outbound attempts into explicit reconciliation work.
 * A provider may have accepted a message before our process died, so
 * the transition is PENDING -> FAILED only; NEVER send automatically.
 *
 * The updatedAt guard avoids touching an attempt still being processed.
 * Runs only for notifications produced by the party outbox.
 */
export async function reconcileStalePartyDeliveries(now = new Date()) {
  const staleBefore = new Date(now.getTime() - 10 * 60_000);
  const result = await prisma.notificationDelivery.updateMany({
    where: {
      notification: { is: { metadata: { path: ["source"], equals: "PARTY_OUTBOX" } } },
      channel: { in: ["EMAIL", "TELEGRAM"] },
      status: "PENDING",
      updatedAt: { lt: staleBefore },
    },
    data: { status: "FAILED", errorMessage: "STALE_PENDING_RECONCILED" },
  });
  return { markedForManualReconciliation: result.count };
}
