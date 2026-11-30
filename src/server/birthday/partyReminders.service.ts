import "server-only";
import { PartyOrderStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { partyStartAt } from "./partyDraft.validation";
import { partyShouldComplete } from "./partyPlanStatus";
import { dueReminder } from "./partyReminders.logic";

const REMINDED_STATUSES = [PartyOrderStatus.ANCHOR_CONFIRMED, PartyOrderStatus.AGREED];

/**
 * Wave 3.6, run by the party-outbox cron: enqueue the 48-hour and 3-hour
 * reminders for confirmed parties (deduplicated per order and kind, delivered
 * by the existing outbox) and mark past confirmed parties COMPLETED.
 * Both queries are bounded by date window and limit.
 */
export async function runPartyReminders(now = new Date(), limit = 200) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = 86_400_000;
  const upcoming = await prisma.partyOrder.findMany({
    where: { status: { in: REMINDED_STATUSES },
      eventDate: { gte: new Date(today.getTime() - day), lte: new Date(today.getTime() + 3 * day) } },
    orderBy: { eventDate: "asc" },
    take: limit,
    select: { id: true, eventDate: true, timeFrom: true,
      items: { where: { role: "ANCHOR" }, select: { confirmedBookingRequestId: true } } },
  });
  let reminders = 0;
  for (const order of upcoming) {
    const requestId = order.items[0]?.confirmedBookingRequestId;
    if (!order.eventDate || !order.timeFrom || !requestId) continue;
    const kind = dueReminder(partyStartAt(order.eventDate, order.timeFrom), now);
    if (!kind) continue;
    const created = await prisma.partyOutbox.createMany({
      data: [{
        eventType: kind === "3h" ? "PARTY_REMINDER_3H" : "PARTY_REMINDER_48H",
        aggregateId: requestId,
        dedupeKey: `party-order:${order.id}:reminder-${kind}`,
        payload: { partyOrderId: order.id, requestId },
      }],
      skipDuplicates: true,
    });
    reminders += created.count;
  }

  const past = await prisma.partyOrder.findMany({
    where: { status: { in: REMINDED_STATUSES }, eventDate: { lt: today } },
    orderBy: { eventDate: "asc" },
    take: limit,
    select: { id: true, status: true, eventDate: true },
  });
  let completed = 0;
  for (const order of past) {
    if (!partyShouldComplete(order, now)) continue;
    const updated = await prisma.partyOrder.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: PartyOrderStatus.COMPLETED, version: { increment: 1 } },
    });
    completed += updated.count;
  }
  return { reminders, completed };
}
