/**
 * Real PostgreSQL: reminders are enqueued once per order and kind, only for
 * confirmed parties; past confirmed parties become COMPLETED.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx src/server/birthday/partyReminders.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { runPartyReminders } from "./partyReminders.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}
const db = new PrismaClient();
after(async () => db.$disconnect());

async function party(status: "ANCHOR_CONFIRMED" | "AGREED" | "ANCHOR_PENDING", eventDate: Date, timeFrom: string) {
  const run = randomUUID().slice(0, 9);
  const owner = await db.user.create({ data: { email: `rem-owner-${run}@example.test` } });
  const parent = await db.user.create({ data: { email: `rem-parent-${run}@example.test` } });
  const business = await db.business.create({ data: { name: `Rem ${run}`, ownerUserId: owner.id, operationalStatus: "ACTIVE" } });
  const order = await db.partyOrder.create({
    data: { ownerUserId: parent.id, citySlug: "minsk", venueMode: "HOME", status, eventDate, timeFrom, timeTo: "23:00" },
  });
  const item = await db.partyOrderItem.create({ data: { partyOrderId: order.id, category: "ANIMATOR", role: "ANCHOR", status: "CONFIRMED" } });
  const request = await db.bookingRequest.create({
    data: { businessId: business.id, userId: parent.id, publicationType: "OFFER", kind: "PARTY", partyOrderItemId: item.id,
      status: "CONFIRMED", partyStage: "CONFIRMED", requestedDate: eventDate, requestedTime: timeFrom,
      customerName: null, customerPhone: null },
  });
  await db.partyOrderItem.update({ where: { id: item.id }, data: { confirmedBookingRequestId: request.id } });
  return order;
}

const reminders = (orderId: string) => db.partyOutbox.findMany({
  where: { dedupeKey: { startsWith: `party-order:${orderId}:reminder-` } }, select: { eventType: true },
});

test("reminders are sent once, only for confirmed parties; past parties complete", async () => {
  const now = new Date("2030-06-10T09:00:00Z");
  const tomorrow = new Date("2030-06-11T00:00:00Z");
  const soon = await party("AGREED", tomorrow, "10:00");          // 22h ahead (Minsk +3) → 48h reminder
  const pending = await party("ANCHOR_PENDING", tomorrow, "10:00");
  const today = await party("ANCHOR_CONFIRMED", new Date("2030-06-10T00:00:00Z"), "14:00"); // 2h ahead → 3h
  const past = await party("AGREED", new Date("2030-06-08T00:00:00Z"), "12:00");

  await runPartyReminders(now);
  await runPartyReminders(now);
  assert.deepEqual((await reminders(soon.id)).map(r => r.eventType), ["PARTY_REMINDER_48H"]);
  assert.deepEqual((await reminders(today.id)).map(r => r.eventType), ["PARTY_REMINDER_3H"], "only the nearest reminder");
  assert.equal((await reminders(pending.id)).length, 0, "unconfirmed parties get no reminder");
  assert.equal((await db.partyOrder.findUniqueOrThrow({ where: { id: past.id } })).status, "COMPLETED");
  assert.equal((await db.partyOrder.findUniqueOrThrow({ where: { id: soon.id } })).status, "AGREED");
});
