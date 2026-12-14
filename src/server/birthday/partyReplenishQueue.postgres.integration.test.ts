import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import prisma from "@/lib/prisma";
import { replenishPartyCandidateWaves } from "./partyCandidateReplenishment.service";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://unset/unset");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/mamago_birthday_it") {
  throw new Error("Disposable localhost mamago_birthday_it database required (seeded by scripts/it/seedPartyIT.ts)");
}
process.env.PARTY_CANDIDATE_AUTO_REPLENISH_ENABLED = "true";
after(() => prisma.$disconnect());

test("items that cannot be matched do not hold the replenishment queue forever", async () => {
  const run = randomUUID().slice(0, 8);
  const parent = await prisma.user.create({ data: { email: `replenish-${run}@example.test` } });
  const day = (offset: number) => new Date(`${new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`);
  async function item(eventDate: Date, updatedAt: string) {
    const order = await prisma.partyOrder.create({ data: {
      ownerUserId: parent.id, citySlug: "no-such-city", venueMode: "HOME", status: "ANCHOR_CONFIRMED",
      eventDate, timeFrom: "12:00", timeTo: "14:00", childrenCount: 8, adultsCount: 2,
    } });
    return prisma.partyOrderItem.create({ data: {
      partyOrderId: order.id, category: "PHOTO", role: "ADDON", status: "PLANNED", updatedAt: new Date(updatedAt),
    } });
  }
  const past = await item(day(-3), "2020-01-01T00:00:00Z");
  const hopeless = await item(day(30), "2020-01-02T00:00:00Z");
  const next = await item(day(31), "2020-01-03T00:00:00Z");
  const touched = async (id: string) =>
    (await prisma.partyOrderItem.findUniqueOrThrow({ where: { id } })).updatedAt.getFullYear() > 2020;

  await replenishPartyCandidateWaves(1);
  assert.equal(await touched(past.id), false, "a past party is not scanned at all");
  assert.equal(await touched(hopeless.id), true);
  assert.equal(await touched(next.id), false);
  await replenishPartyCandidateWaves(1);
  assert.equal(await touched(next.id), true, "the second run reaches the next item");
});
