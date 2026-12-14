/**
 * LX-02 / U-05 / U-55: delivery health reports a stalled dispatcher and only recent
 * failures; the dispatcher delivers live business events without an env flag and closes
 * stale ones silently. Disposable localhost PostgreSQL only.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import type { PartyRequestStage } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getPartyDeliveryHealth } from "./partyDeliveryHealth.service";
import { dispatchPartyOutbox } from "./partyOutbox.service";
import { partyNotificationId } from "./partyOutbox.logic";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("party delivery health tests require a disposable localhost PostgreSQL DATABASE_URL");
}
const run = randomUUID();
const outboxIds: string[] = [];
const userIds: string[] = [];
const businessIds: string[] = [];
const orderIds: string[] = [];

after(async () => {
  await prisma.partyOutbox.deleteMany({ where: { id: { in: outboxIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.bookingRequest.deleteMany({ where: { businessId: { in: businessIds } } });
  await prisma.partyOrder.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.business.deleteMany({ where: { id: { in: businessIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

async function outbox(aggregateId: string, createdAt: Date, extra: { status?: "FAILED"; attempts?: number; updatedAt?: Date } = {}) {
  const row = await prisma.partyOutbox.create({ data: {
    eventType: "PARTY_REQUEST_SENT", aggregateId, payload: {}, createdAt, nextAttemptAt: createdAt,
    dedupeKey: `health:${run}:${outboxIds.length}`, ...extra,
  } });
  outboxIds.push(row.id);
  return row.id;
}
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

test("a stalled dispatcher requires attention; a fresh event does not", async () => {
  const base = await getPartyDeliveryHealth();
  const stale = await outbox(`agg-${run}`, minutesAgo(30));
  const fresh = await outbox(`agg-${run}`, minutesAgo(1));
  const stalled = await getPartyDeliveryHealth();
  assert.equal(stalled.stalePendingOutbox - base.stalePendingOutbox, 1, "only the stale event counts");
  assert.equal(stalled.requiresAttention, true);
  await prisma.partyOutbox.updateMany({ where: { id: { in: [stale, fresh] } }, data: { status: "SENT" } });
  assert.equal((await getPartyDeliveryHealth()).stalePendingOutbox, base.stalePendingOutbox);
});

test("only failures of the last 24 hours raise the alarm", async () => {
  const base = await getPartyDeliveryHealth();
  await outbox(`agg-${run}`, minutesAgo(3 * 24 * 60), { status: "FAILED", attempts: 5, updatedAt: minutesAgo(2 * 24 * 60) });
  assert.equal((await getPartyDeliveryHealth()).exhaustedOutbox, base.exhaustedOutbox, "old failure is history");
  await outbox(`agg-${run}`, minutesAgo(60), { status: "FAILED", attempts: 5, updatedAt: minutesAgo(30) });
  assert.equal((await getPartyDeliveryHealth()).exhaustedOutbox - base.exhaustedOutbox, 1);
});

test("live business events are delivered without a flag, stale ones are closed silently", async () => {
  delete process.env.BUSINESS_BOOKINGS_INBOX_UI;
  const parent = await prisma.user.create({ data: { email: `health-parent-${run}@example.invalid` } });
  const owner = await prisma.user.create({ data: { email: `health-owner-${run}@example.invalid` } });
  userIds.push(parent.id, owner.id);
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Synthetic health test",
    members: { create: { userId: owner.id, role: "OWNER", isActive: true } } } });
  businessIds.push(business.id);
  async function request(stage: PartyRequestStage) {
    const order = await prisma.partyOrder.create({ data: {
      ownerUserId: parent.id, citySlug: "minsk", venueMode: "HOME",
      items: { create: { role: "ANCHOR", category: "ANIMATOR", position: 0 } },
    }, select: { id: true, items: { select: { id: true } } } });
    orderIds.push(order.id);
    return prisma.bookingRequest.create({ data: { businessId: business.id, userId: parent.id, kind: "PARTY",
      publicationType: "OFFER", partyStage: stage, partyOrderItemId: order.items[0].id } });
  }
  // createdAt 0 puts both fixtures at the head of the queue.
  const live = await outbox((await request("SENT")).id, new Date(0));
  const stale = await outbox((await request("EXPIRED")).id, new Date(1));
  await dispatchPartyOutbox(2);

  const rows = await prisma.partyOutbox.findMany({ where: { id: { in: [live, stale] } }, select: { status: true } });
  assert.deepEqual(rows.map((row) => row.status), ["SENT", "SENT"]);
  assert.equal(await prisma.notification.count({ where: { id: partyNotificationId(live, owner.id) } }), 1);
  assert.equal(await prisma.notification.count({ where: { id: partyNotificationId(stale, owner.id) } }), 0);
});
