import { Prisma, type PrismaClient } from "@prisma/client";

type HoldIntent = {
  businessId: string;
  requestKey: string;
  startsAt: Date;
  endsAt: Date;
  holdUntil: Date;
  reach: number;
};

// Global namespace: do not split by city or audience while overlap is unknown.
const LOCK_NAMESPACE = 1235;
const LOCK_RESOURCE = 1;

async function lockInventory(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(${LOCK_NAMESPACE}::int, ${LOCK_RESOURCE}::int)`;
}

function validate(input: HoldIntent) {
  const { businessId, requestKey, startsAt, endsAt, holdUntil, reach } = input;
  if (!businessId.trim() || !requestKey.trim() || requestKey.length > 128 ||
      !Number.isInteger(reach) || reach < 1 || reach > 2_147_483_647 ||
      ![startsAt, endsAt, holdUntil].every(d => Number.isFinite(d.getTime())) ||
      startsAt >= endsAt || holdUntil > startsAt ||
      endsAt.getTime() - startsAt.getTime() > 30 * 86_400_000) {
    throw new RangeError("Invalid reach hold");
  }
}

/**
 * Internal inventory-only operation. Caller MUST authorize business and resolve
 * a trusted capacity ceiling BEFORE exposure to any client. The callback
 * refreshes the gross conservative capacity under the same lock, without
 * subtracting holds; never use a client-supplied number or stale quote.
 * No payment, moderation, or delivery authorization is implemented here.
 */
export async function reserveNativeAdReach(
  prisma: PrismaClient,
  input: HoldIntent,
  grossCapacity: (tx: Prisma.TransactionClient) => Promise<number | null>,
) {
  validate(input);
  return prisma.$transaction(async tx => {
    await lockInventory(tx);
    const previous = await tx.nativeAdReachHold.findUnique({
      where: { businessId_requestKey: { businessId: input.businessId, requestKey: input.requestKey } },
    });
    if (previous) {
      if (previous.reach !== input.reach ||
          previous.startsAt.getTime() !== input.startsAt.getTime() ||
          previous.endsAt.getTime() !== input.endsAt.getTime() ||
          previous.holdUntil.getTime() !== input.holdUntil.getTime()) {
        throw new RangeError("Request key already used");
      }
      return { hold: previous, replayed: true };
    }
    const capacity = await grossCapacity(tx);
    if (capacity === null || !Number.isSafeInteger(capacity) || capacity < 0) {
      throw new RangeError("Inventory unavailable");
    }
    const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const now = clock.now;
    if (input.holdUntil <= now || input.startsAt <= now) {
      throw new RangeError("Hold period expired");
    }
    const committed = await tx.nativeAdReachHold.aggregate({
      where: {
        releasedAt: null, holdUntil: { gt: now },
        startsAt: { lt: input.endsAt }, endsAt: { gt: input.startsAt },
      },
      _sum: { reach: true },
    });
    if (input.reach > capacity - (committed._sum.reach ?? 0)) {
      throw new RangeError("Insufficient inventory");
    }
    const hold = await tx.nativeAdReachHold.create({ data: input });
    return { hold, replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Release only the authenticated business's hold; retain retry history. */
export async function releaseNativeAdReach(prisma: PrismaClient, businessId: string, id: string) {
  return prisma.$transaction(async tx => {
    await lockInventory(tx);
    const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const result = await tx.nativeAdReachHold.updateMany({
      where: { id, businessId, releasedAt: null },
      data: { releasedAt: clock.now },
    });
    return result.count === 1;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
