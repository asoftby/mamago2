import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { reserveNativeAdReach, releaseNativeAdReach } from "./nativeAdReachHold";

const url = new URL(process.env.NATIVE_AD_TEST_DATABASE_URL ?? "postgresql://invalid@127.0.0.1:1/invalid");
if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/native_reach_test") {
  throw new Error("Dedicated local native_reach_test database required");
}
const prisma = new PrismaClient({ datasourceUrl: url.toString() });

test("PostgreSQL: concurrent reservations, retries, release, expiry and rollback", async () => {
  const prefix = crypto.randomUUID();
  const users: string[] = [];
  const businesses: string[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const user = await prisma.user.create({ data: { email: prefix + "-" + i + "@example.invalid", role: "BUSINESS_OWNER" } });
      users.push(user.id);
      const business = await prisma.business.create({ data: { name: "Synthetic " + i, ownerUserId: user.id } });
      businesses.push(business.id);
    }
    const now = Date.now();
    const startsAt = new Date(now + 3_600_000);
    const endsAt = new Date(now + 86_400_000);
    const holdUntil = new Date(now + 1_800_000);
    const intents = businesses.map((businessId, i) => ({
      businessId, requestKey: prefix + "-" + i, startsAt, endsAt, holdUntil, reach: 80,
    }));
    const capacity = async () => 100;
    const concurrent = await Promise.allSettled(intents.map(intent => reserveNativeAdReach(prisma, intent, capacity)));
    assert.equal(concurrent.filter(x => x.status === "fulfilled").length, 1);
    const winnerIndex = concurrent.findIndex(x => x.status === "fulfilled");
    const winner = concurrent[winnerIndex];
    const loser = concurrent[1 - winnerIndex];
    assert.equal(winner.status, "fulfilled");
    assert.equal(loser.status, "rejected");
    if (loser.status === "rejected") assert.match(String(loser.reason), /Insufficient inventory/);
    if (winner.status !== "fulfilled") throw new Error("No winner");
    const hold = winner.value.hold;
    const replay = await reserveNativeAdReach(prisma, intents[winnerIndex], capacity);
    assert.equal(replay.hold.id, hold.id);
    assert.equal(replay.replayed, true);
    await assert.rejects(reserveNativeAdReach(prisma, { ...intents[winnerIndex], reach: 79 }, capacity), /Request key already used/);
    assert.equal(await releaseNativeAdReach(prisma, businesses[1 - winnerIndex], hold.id), false);
    assert.equal(await releaseNativeAdReach(prisma, businesses[winnerIndex], hold.id), true);
    assert.equal(await releaseNativeAdReach(prisma, businesses[winnerIndex], hold.id), false);
    assert.equal((await reserveNativeAdReach(prisma, intents[winnerIndex], capacity)).hold.id, hold.id);
    const second = await reserveNativeAdReach(prisma, intents[1 - winnerIndex], capacity);
    assert.equal(second.replayed, false);
    await prisma.nativeAdReachHold.update({ where: { id: second.hold.id }, data: { holdUntil: new Date(now - 1000) } });
    const retry = { ...intents[winnerIndex], requestKey: prefix + "-fresh" };
    await assert.rejects(reserveNativeAdReach(prisma, retry, async () => null), /Inventory unavailable/);
    await assert.rejects(reserveNativeAdReach(prisma, retry, async () => { throw new Error("capacity failed"); }), /capacity failed/);
    assert.equal(await prisma.nativeAdReachHold.count({ where: { businessId: retry.businessId, requestKey: retry.requestKey } }), 0);
    const fresh = await reserveNativeAdReach(prisma, retry, capacity);
    assert.equal(fresh.hold.reach, 80);
    const adjacent = { ...retry, requestKey: prefix + "-adjacent", startsAt: endsAt, endsAt: new Date(endsAt.getTime() + 86_400_000) };
    assert.equal((await reserveNativeAdReach(prisma, adjacent, capacity)).hold.reach, 80);
    await assert.rejects(reserveNativeAdReach(prisma, { ...retry, requestKey: prefix + "-expired", holdUntil: new Date(now - 1000) }, capacity), /Hold period expired/);
  } finally {
    await prisma.nativeAdReachHold.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.business.deleteMany({ where: { id: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  }
});
