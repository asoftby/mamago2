/**
 * Real PostgreSQL: the plan is owner-only, shown once the main service is
 * confirmed, and hides performer contacts of services that are not confirmed.
 *
 * DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/mamago_birthday_it \
 *   NODE_OPTIONS=--conditions=react-server pnpm exec tsx src/server/birthday/partyPlan.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { loadPartyPlan } from "./partyPlan.service";

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.port !== "5434" ||
    url.pathname !== "/mamago_birthday_it") {
  throw new Error("Party integration only permits localhost:5434/mamago_birthday_it");
}
const db = new PrismaClient();
after(async () => db.$disconnect());

test("plan: owner-only, confirmed parties only, contacts only for confirmed services", async () => {
  const run = randomUUID().slice(0, 9);
  const parent = await db.user.create({ data: { email: `plan-parent-${run}@example.test` } });
  const stranger = await db.user.create({ data: { email: `plan-stranger-${run}@example.test` } });
  const offerTitle = (title: string, phone: string) => db.offer.create({
    data: { title: `${title} ${run}`, kind: "SERVICE", productType: "PARTY_SERVICE", status: "PUBLISHED", contactPhone: phone },
  });
  const venue = await offerTitle("Зал", "+375171111111");
  const show = await offerTitle("Шоу", "+375292222222");
  const order = await db.partyOrder.create({
    data: { ownerUserId: parent.id, citySlug: "minsk", venueMode: "VENUE", status: "DRAFT",
      eventDate: new Date(Date.now() + 10 * 86_400_000), timeFrom: "12:00", timeTo: "14:00", childName: "Аня" },
  });
  await db.partyOrderItem.create({ data: { partyOrderId: order.id, category: "VENUE", role: "ANCHOR", status: "CONFIRMED", offerId: venue.id } });
  await db.partyOrderItem.create({ data: { partyOrderId: order.id, category: "SHOW", role: "STANDALONE", status: "REQUESTED", offerId: show.id, position: 1 } });

  assert.equal(await loadPartyPlan(parent.id, order.id), null, "no plan for a draft");
  await db.partyOrder.update({ where: { id: order.id }, data: { status: "ANCHOR_CONFIRMED" } });
  assert.equal(await loadPartyPlan(stranger.id, order.id), null, "another account sees nothing");
  const plan = await loadPartyPlan(parent.id, order.id);
  assert.ok(plan);
  assert.equal(plan.services.length, 1);
  assert.equal(plan.services[0].phone, "+375171111111");
  assert.equal(plan.pendingCount, 1);
  assert.ok(!JSON.stringify(plan).includes("+375292222222"), "unconfirmed performer contacts stay hidden");
});
