/**
 * LX-02: delivery health exposes withheld business events and a stalled
 * dispatcher. Disposable localhost PostgreSQL only.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import prisma from "@/lib/prisma";
import { getPartyDeliveryHealth } from "./partyDeliveryHealth.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("party delivery health tests require a disposable localhost PostgreSQL DATABASE_URL");
}
const run = randomUUID();
const ids: string[] = [];

after(async () => {
  await prisma.partyOutbox.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

async function outbox(eventType: string, minutesAgo: number) {
  const createdAt = new Date(Date.now() - minutesAgo * 60_000);
  const row = await prisma.partyOutbox.create({ data: {
    eventType, aggregateId: `agg-${run}`, payload: {}, dedupeKey: `health:${run}:${ids.length}`, createdAt, nextAttemptAt: createdAt,
  } });
  ids.push(row.id);
  return row.id;
}

test("withheld business events and a stalled dispatcher require attention", async () => {
  const flagOff = {};
  const flagOn = { BUSINESS_BOOKINGS_INBOX_UI: "true" };
  const base = await getPartyDeliveryHealth(new Date(), flagOff);
  const baseOn = await getPartyDeliveryHealth(new Date(), flagOn);

  const businessEvent = await outbox("PARTY_REQUEST_SENT", 30);
  const fresh = await outbox("PARTY_REQUEST_SENT", 1);

  const off = await getPartyDeliveryHealth(new Date(), flagOff);
  assert.equal(off.heldOutbox - base.heldOutbox, 1, "only the stale held event counts");
  assert.equal(off.requiresAttention, true);

  const on = await getPartyDeliveryHealth(new Date(), flagOn);
  assert.equal(on.heldOutbox, 0, "nothing is withheld once the inbox flag is on");
  assert.equal(on.stalePendingOutbox - baseOn.stalePendingOutbox, 1, "undispatched event means the scheduler is not running");
  assert.equal(on.requiresAttention, true);

  await prisma.partyOutbox.updateMany({ where: { id: { in: [businessEvent, fresh] } }, data: { status: "SENT" } });
  const healed = await getPartyDeliveryHealth(new Date(), flagOn);
  assert.equal(healed.stalePendingOutbox, baseOn.stalePendingOutbox);
});
