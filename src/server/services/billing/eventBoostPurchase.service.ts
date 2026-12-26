import { boostPrice } from "@/lib/billing/boostOptions";
import { utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";
import { BillingReferenceType, BillingTransactionType, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY } from "@/lib/billing/money";
import { BOOST_OPTION_DEFINITIONS, type BoostOptionId } from "@/lib/billing/boostOptions";
import { getConfiguredBoostOptions } from "@/server/services/billing/boostPurchase.service";
import { debitBusinessDepositInTx } from "@/server/services/billing/billingAccount.service";
import { validateBoostTargetRegions } from "@/server/geo/boostRegionTargeting";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { assertPaidBoostPurchaserInTx } from "@/server/services/billing/paidBoostAuthorization";

export async function purchaseEventBoost(params: {
  businessId: string;
  ownerUserId: string;
  activityId: string;
  optionId: BoostOptionId;
  requestKey: string;
  targetRegionIds: string[];
}) {
  const definition = BOOST_OPTION_DEFINITIONS.find((item) => item.id === params.optionId);
  if (!definition) throw new Error("Unknown Boost option");
  const targetRegionIds = await validateBoostTargetRegions(params.targetRegionIds);

  return prisma.$transaction(async (tx) => {
    // Paid Boost spends money: authorize before replay disclosure or any debit.
    await assertPaidBoostPurchaserInTx(tx, params.businessId, params.ownerUserId);
    const replay = await tx.boost.findUnique({
      where: { purchaseRequestKey: params.requestKey },
      include: { billingTransaction: { select: { billingAccount: { select: { businessId: true } } } } },
    });
    if (replay) {
      if (replay.billingTransaction?.billingAccount.businessId !== params.businessId ||
          replay.activityId !== params.activityId || replay.durationDays !== definition.durationDays ||
          JSON.stringify([...replay.targetRegionIds].sort()) !== JSON.stringify([...targetRegionIds].sort())) {
        throw new Error("Ключ запроса уже использован для другой покупки.");
      }
      return { boostId: replay.id, endsAt: replay.endAt, idempotentReplay: true };
    }

    // Keep a valid, already-authorized replay independent of subsequent price changes.
    const option = getConfiguredBoostOptions().find((item) => item.id === params.optionId);
    if (!option) throw new Error("Тариф Boost недоступен.");

    await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${params.activityId} FOR UPDATE`;
    const now = new Date();
    const event = await tx.activity.findFirst({
      where: {
        id: params.activityId,
        type: "EVENT",
        status: "PUBLISHED",
        AND: [
          getPublicListingActivityWhere(now),
          { OR: [
            { businessId: params.businessId },
            { businessId: null, ownerUserId: params.ownerUserId },
          ] },
        ],
      },
      select: { id: true, title: true },
    });
    if (!event) throw new Error("Событие не доступно в афише или не принадлежит вашему бизнесу.");

    const active = await tx.boost.findFirst({
      where: { activityId: event.id, startAt: { lte: now }, endAt: { gt: now } },
      select: { id: true },
    });
    if (active) throw new Error("Для этого события уже действует Boost.");

    const account = await tx.billingAccount.findUnique({
      where: { businessId: params.businessId },
      select: { id: true, status: true, currency: true },
    });
    if (!account || account.status !== "ACTIVE" || account.currency !== BILLING_CURRENCY) {
      throw new Error("Необходим активный депозитный счёт в BYN.");
    }

    const price = boostPrice(option.price, targetRegionIds);
    const boost = await tx.boost.create({
      data: {
        activityId: event.id,
        businessId: params.businessId,
        startAt: now,
        endAt: new Date(now.getTime() + option.durationDays * 86_400_000),
        durationDays: option.durationDays,
        price: new Prisma.Decimal(price),
        currency: BILLING_CURRENCY,
        purchaseRequestKey: params.requestKey,
        targetRegionIds,
      },
    });
    const transaction = await debitBusinessDepositInTx(tx, {
      accountId: account.id,
      amount: price,
      type: BillingTransactionType.FEATURE_CHARGE,
      description: `Boost события «${event.title}» на ${option.durationDays} дн.`,
      referenceType: BillingReferenceType.EVENT,
      referenceId: boost.id,
      idempotencyKey: `boost:${params.requestKey}`,
      metadata: {
        boostId: boost.id, activityId: event.id, optionId: option.id,
        targetRegionIds, durationDays: option.durationDays, price,
        currency: BILLING_CURRENCY, requestKey: params.requestKey,
      },
    });
    await tx.boost.update({
      where: { id: boost.id }, data: { billingTransactionId: transaction.id },
    });
    // Only the cash deposit purchase path schedules fulfillment.
    await tx.$executeRaw`
      INSERT INTO "BoostFulfillment" ("chargeId", "boostId", "startAt", "endAt", "checkedAt")
      VALUES (${transaction.id}, ${boost.id}, ${utcEventTimestampSql(boost.startAt)}, ${utcEventTimestampSql(boost.endAt)}, ${utcEventTimestampSql(boost.startAt)})
    `;
    return { boostId: boost.id, endsAt: boost.endAt, idempotentReplay: false };
  });
}
