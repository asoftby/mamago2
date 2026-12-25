import assert from "node:assert/strict";
import test from "node:test";
import {
  BillingReferenceType,
  Prisma,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  BillingIdempotencyConflictError,
  BillingInsufficientFundsError,
  creditBusinessDeposit,
  debitBusinessDeposit,
  recalculateDepositBalance,
  suspendBillingAccount,
  reactivateBillingAccount,
} from "./billingAccount.service";
import { createRefund, getRefundPreview, RefundNotAllowedError } from "./billingTransaction.service";
import {
  BoostAlreadyActiveError,
  BoostPurchaseNotAllowedError,
  BoostPricingUnavailableError,
  getConfiguredBoostOptions,
  purchaseOfferBoost,
} from "./boostPurchase.service";
import { purchaseEventBoost } from "./eventBoostPurchase.service";
import { boostPrice } from "@/lib/billing/boostOptions";
import { reconcileBillingAccounts } from "./billingReconciliation.service";
import { getBillingOverview } from "./billingAdmin.service";
import { getBusinessWorkspaceData } from "../business/businessWorkspace.service";
import { PaidBoostMembershipRequiredError } from "./paidBoostAuthorization";
import { registerPromotionActionFromUserEvent } from "../promotion/promotion.service";

// Offer Boost is only sold while «Занятия» are public (LX-03). The billing CI job
// runs without APP_ENV, which is fail-closed, so enable the surface by default;
// the LX-03 cases switch it off explicitly.
process.env.ENABLE_PUBLIC_CLASSES = "true";
const prefix = `task13-${Date.now()}`;
let userId = "";
let businessId = "";
let accountId = "";
let offerId = "";
let managerId = "";
let foreignOwnerId = "";
let foreignBusinessId = "";

async function resetFinancialState(balance: string) {
  await prisma.boost.deleteMany({ where: { offerId } });
  await prisma.billingTransaction.deleteMany({ where: { billingAccountId: accountId } });
  await prisma.billingAccount.update({
    where: { id: accountId },
    data: { depositBalance: new Prisma.Decimal(balance), creditLimit: 0 },
  });
  if (balance !== "0.00") {
    await prisma.billingTransaction.create({
      data: {
        billingAccountId: accountId,
        type: "DEPOSIT_TOPUP",
        status: "SUCCEEDED",
        amount: new Prisma.Decimal(balance),
        currency: "BYN",
        description: "Disposable opening balance",
        idempotencyKey: `${prefix}:opening:${balance}:${crypto.randomUUID()}`,
      },
    });
  }
}

test.before(async () => {
  process.env.BOOST_PRICE_1D_BYN = "5";
  process.env.BOOST_PRICE_3D_BYN = "12";
  process.env.BOOST_PRICE_7D_BYN = "25";

  const user = await prisma.user.create({ data: { email: `${prefix}@example.invalid`, role: "BUSINESS_OWNER" } });
  userId = user.id;
  const business = await prisma.business.create({
    data: { name: `${prefix} business`, ownerUserId: user.id, status: "APPROVED" },
  });
  businessId = business.id;
  await prisma.businessMember.create({ data: { businessId, userId, role: "OWNER", isActive: true } });
  const manager = await prisma.user.create({ data: { email: `${prefix}-manager@example.invalid` } });
  managerId = manager.id;
  await prisma.businessMember.create({ data: { businessId, userId: managerId, role: "MANAGER", isActive: true } });
  const foreignOwner = await prisma.user.create({ data: { email: `${prefix}-foreign@example.invalid`, role: "BUSINESS_OWNER" } });
  foreignOwnerId = foreignOwner.id;
  const foreignBusiness = await prisma.business.create({
    data: { name: `${prefix} foreign business`, ownerUserId: foreignOwnerId, status: "APPROVED" },
  });
  foreignBusinessId = foreignBusiness.id;
  await prisma.businessMember.create({ data: { businessId: foreignBusinessId, userId: foreignOwnerId, role: "OWNER", isActive: true } });
  const account = await prisma.billingAccount.create({
    data: { businessId, depositBalance: 0, currency: "BYN" },
  });
  accountId = account.id;
  const place = await prisma.place.create({
    data: {
      title: `${prefix} place`,
      shortDesc: "Disposable financial test place",
      activityTypes: [],
      ageTags: [],
      visitFormats: [],
      createdByUserId: user.id,
      ownerBusinessId: businessId,
      status: "PUBLISHED",
    },
  });
  const offer = await prisma.offer.create({
    data: { placeId: place.id, kind: "SERVICE", title: `${prefix} offer`, status: "PUBLISHED" },
  });
  offerId = offer.id;
});

test.after(async () => {
  await prisma.boost.deleteMany({ where: { offerId } });
  await prisma.billingTransaction.deleteMany({ where: { billingAccountId: accountId } });
  await prisma.billingAccount.deleteMany({ where: { id: accountId } });
  await prisma.businessMember.deleteMany({ where: { businessId: { in: [businessId, foreignBusinessId] } } });
  await prisma.business.deleteMany({ where: { id: { in: [businessId, foreignBusinessId] } } });
  await prisma.user.deleteMany({ where: { id: { in: [userId, managerId, foreignOwnerId] } } });
  await prisma.$disconnect();
});

test("concurrent 80 + 80 debit from 100 allows exactly one movement", async () => {
  await resetFinancialState("100.00");
  const results = await Promise.allSettled([
    debitBusinessDeposit({
      accountId, amount: 80, type: "MANUAL_ADJUSTMENT", description: "first",
      idempotencyKey: `${prefix}:debit-a`,
    }),
    debitBusinessDeposit({
      accountId, amount: 80, type: "MANUAL_ADJUSTMENT", description: "second",
      idempotencyKey: `${prefix}:debit-b`,
    }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected && rejected.reason instanceof BillingInsufficientFundsError);
  const account = await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } });
  assert.equal(account.depositBalance.toFixed(2), "20.00");
  assert.equal(await prisma.billingTransaction.count({
    where: { billingAccountId: accountId, amount: new Prisma.Decimal(-80), status: "SUCCEEDED" },
  }), 1);
});

test("credit and debit request keys are idempotent and operation-bound", async () => {
  await resetFinancialState("0.00");
  const creditKey = `${prefix}:admin-credit`;
  await Promise.all([
    creditBusinessDeposit({ accountId, amount: 100, description: "top-up", idempotencyKey: creditKey }),
    creditBusinessDeposit({ accountId, amount: 100, description: "top-up", idempotencyKey: creditKey }),
  ]);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "100.00");
  assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, idempotencyKey: creditKey } }), 1);

  const debitKey = `${prefix}:admin-debit`;
  await Promise.all([
    debitBusinessDeposit({ accountId, amount: 10, type: "MANUAL_ADJUSTMENT", description: "adjust", idempotencyKey: debitKey }),
    debitBusinessDeposit({ accountId, amount: 10, type: "MANUAL_ADJUSTMENT", description: "adjust", idempotencyKey: debitKey }),
  ]);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "90.00");
  await assert.rejects(
    debitBusinessDeposit({ accountId, amount: 11, type: "MANUAL_ADJUSTMENT", description: "conflict", idempotencyKey: debitKey }),
    BillingIdempotencyConflictError,
  );
});

test("refund is debit-only, capped and idempotent", async () => {
  await resetFinancialState("100.00");
  const debit = await debitBusinessDeposit({
    accountId, amount: 40, type: "FEATURE_CHARGE", description: "paid feature",
    referenceType: BillingReferenceType.OFFER, referenceId: offerId,
    idempotencyKey: `${prefix}:refundable-debit`,
  });
  const refundKey = `${prefix}:refund`;
  const [first, replay] = await Promise.all([
    createRefund({ parentTransactionId: debit.id, amount: 15, currency: "BYN", idempotencyKey: refundKey, reason: "QA reversal" }),
    createRefund({ parentTransactionId: debit.id, amount: 15, currency: "BYN", idempotencyKey: refundKey, reason: "QA reversal" }),
  ]);
  assert.equal(first.refund.id, replay.refund.id);
  assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, idempotencyKey: refundKey } }), 1);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "75.00");
  await assert.rejects(createRefund({
    parentTransactionId: debit.id, amount: 30, currency: "BYN",
    idempotencyKey: `${prefix}:refund-over-cap`, reason: "too much",
  }));

  const topup = await prisma.billingTransaction.findFirstOrThrow({
    where: { billingAccountId: accountId, type: "DEPOSIT_TOPUP" },
  });
  await assert.rejects(
    createRefund({ parentTransactionId: topup.id, amount: 10, currency: "BYN", idempotencyKey: `${prefix}:bad-topup-refund`, reason: "invalid" }),
    RefundNotAllowedError,
  );
  await assert.rejects(
    createRefund({ parentTransactionId: first.refund.id, amount: 1, currency: "BYN", idempotencyKey: `${prefix}:refund-refund`, reason: "invalid" }),
    RefundNotAllowedError,
  );
});

test("financial writes reject non-finite, over-precision and excessive amounts", async () => {
  await resetFinancialState("100.00");
  await assert.rejects(creditBusinessDeposit({ accountId, amount: 1.001, description: "invalid" }));
  await assert.rejects(creditBusinessDeposit({ accountId, amount: Number.POSITIVE_INFINITY, description: "invalid" }));
  await assert.rejects(creditBusinessDeposit({ accountId, amount: 1_000_000.01, description: "invalid" }));
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "100.00");
});

test("Boost uses server price and atomically links one debit", async () => {
  await resetFinancialState("100.00");
  assert.deepEqual(getConfiguredBoostOptions(), [
    { id: "BOOST_1_DAY", durationDays: 1, price: 5, currency: "BYN" },
    { id: "BOOST_3_DAYS", durationDays: 3, price: 12, currency: "BYN" },
    { id: "BOOST_7_DAYS", durationDays: 7, price: 25, currency: "BYN" },
  ]);
  const key = `${prefix}:boost-success`;
  const purchase = await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_3_DAYS", requestKey: key });
  const replay = await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_3_DAYS", requestKey: key });
  await assert.rejects(
    purchaseOfferBoost({ businessId: foreignBusinessId, actorUserId: foreignOwnerId, offerId, optionId: "BOOST_3_DAYS", requestKey: key }),
    BoostPurchaseNotAllowedError,
  );
  const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`
    SELECT COUNT(*)::int AS count FROM "BoostFulfillment" WHERE "chargeId" = ${purchase.transaction?.id}
      AND "boostId" = ${purchase.boost.id} AND "confirmedAt" IS NULL AND "activatedAt" IS NULL
  `;
  assert.equal(count, 1);
  const oldEnv = process.env.APP_ENV;
  const oldClasses = process.env.ENABLE_PUBLIC_CLASSES;
  try {
    process.env.APP_ENV = "production";
    process.env.ENABLE_PUBLIC_CLASSES = "false";
    const params = { businessId, actorUserId: userId, offerId, optionId: "BOOST_3_DAYS" as const };
    assert.equal((await purchaseOfferBoost({ ...params, requestKey: key })).idempotentReplay, true);
    await assert.rejects(purchaseOfferBoost({ ...params, requestKey: key + "-disabled" }), /Каталог занятий/);
  } finally {
    if (oldEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = oldEnv;
    if (oldClasses === undefined) delete process.env.ENABLE_PUBLIC_CLASSES; else process.env.ENABLE_PUBLIC_CLASSES = oldClasses;
  }
  assert.equal(purchase.boost.id, replay.boost.id);
  assert.equal(purchase.boost.price?.toFixed(2), "12.00");
  assert.equal(purchase.boost.durationDays, 3);
  assert.equal(purchase.boost.billingTransactionId, purchase.transaction?.id);
  assert.equal(purchase.transaction?.amount.toFixed(2), "-12.00");
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "88.00");
  assert.equal(await prisma.boost.count({ where: { offerId } }), 1);
});

test("Boost charges exactly the price shown for the chosen reach, for offers and events", async () => {
  const country = await prisma.country.upsert({
    where: { slug: "belarus" }, update: { isActive: true }, create: { slug: "belarus", name: "Беларусь", isoCode: "BY", isActive: true },
  });
  const regionIds: string[] = [];
  for (const n of [1, 2, 3]) {
    const region = await prisma.region.create({
      data: { countryId: country.id, type: "OBLAST", isActive: true, name: `${prefix} oblast ${n}`, slug: `${prefix}-oblast-${n}` },
    });
    regionIds.push(region.id);
  }
  const startsAt = new Date(Date.now() + 7 * 86_400_000);
  const event = await prisma.activity.create({
    data: {
      type: "EVENT", title: `${prefix} event`, shortDesc: "Disposable event", status: "PUBLISHED", scheduleMode: "MULTI_DATE",
      ownerUserId: userId, businessId, nextOccurrenceAt: startsAt, sessions: { create: { startsAt } },
    },
  });
  const [a, b, c] = regionIds;
  // The dialog renders boostPrice(option.price, regions); the literal sums pin the approved rule.
  const cases = [
    { regions: [a], charged: "12.00" },
    { regions: [a, b], charged: "14.40" },
    { regions: [a, b, c], charged: "16.80" },
    { regions: ["*"], charged: "24.00" },
  ];
  try {
    for (const [index, { regions, charged }] of cases.entries()) {
      const shown = boostPrice(12, regions);
      assert.equal(shown.toFixed(2), charged);
      const common = { businessId, optionId: "BOOST_3_DAYS" as const, targetRegionIds: regions };
      const buyers = {
        offer: async () => (await purchaseOfferBoost({
          ...common, actorUserId: userId, offerId, requestKey: `${prefix}:reach-offer-${index}`,
        })).boost.id,
        event: async () => (await purchaseEventBoost({
          ...common, ownerUserId: userId, activityId: event.id, requestKey: `${prefix}:reach-event-${index}`,
        })).boostId,
      };
      for (const [kind, buy] of Object.entries(buyers)) {
        await prisma.boost.deleteMany({ where: { activityId: event.id } });
        await resetFinancialState("100.00");
        const boost = await prisma.boost.findUniqueOrThrow({
          where: { id: await buy() }, include: { billingTransaction: true },
        });
        assert.equal(boost.price?.toFixed(2), charged, `${kind}: stored price`);
        assert.equal(boost.billingTransaction?.amount.toFixed(2), `-${charged}`, `${kind}: debit`);
        assert.deepEqual(boost.targetRegionIds, regions, `${kind}: reach`);
        const account = await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } });
        assert.equal(account.depositBalance.toFixed(2), (100 - shown).toFixed(2), `${kind}: balance`);
      }
    }
  } finally {
    await prisma.boost.deleteMany({ where: { activityId: event.id } });
    await prisma.activity.delete({ where: { id: event.id } });
    await prisma.region.deleteMany({ where: { id: { in: regionIds } } });
  }
});

test("LX-03: paid Offer Boost is refused without a debit while «Занятия» are not public", async () => {
  await resetFinancialState("100.00");
  const previous = { APP_ENV: process.env.APP_ENV, ENABLE_PUBLIC_CLASSES: process.env.ENABLE_PUBLIC_CLASSES };
  process.env.APP_ENV = "production";
  delete process.env.ENABLE_PUBLIC_CLASSES;
  try {
    for (const actorUserId of [userId, managerId]) {
      await assert.rejects(
        purchaseOfferBoost({ businessId, actorUserId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:no-surface:${actorUserId}` }),
        BoostPurchaseNotAllowedError,
      );
    }
    assert.equal(await prisma.boost.count({ where: { offerId } }), 0);
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, type: "FEATURE_CHARGE" } }), 0);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "100.00");

    // Explicitly enabled «Занятия» on PROD restore the paid Boost.
    process.env.ENABLE_PUBLIC_CLASSES = "true";
    const enabled = await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:surface-on` });
    assert.equal(enabled.transaction?.amount.toFixed(2), "-5.00");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("LX-03: a replay of an earlier paid Boost stays idempotent after «Занятия» are hidden", async () => {
  await resetFinancialState("100.00");
  const key = `${prefix}:replay-after-hide`;
  const created = await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: key });
  const previous = { APP_ENV: process.env.APP_ENV, ENABLE_PUBLIC_CLASSES: process.env.ENABLE_PUBLIC_CLASSES };
  process.env.APP_ENV = "production";
  delete process.env.ENABLE_PUBLIC_CLASSES;
  try {
    const replay = await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: key });
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.boost.id, created.boost.id);
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, type: "FEATURE_CHARGE" } }), 1);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "95.00");
  } finally {
    for (const [key2, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key2];
      else process.env[key2] = value;
    }
  }
});

test("Boost pricing rejects unsupported options and fails closed on missing or invalid config", async () => {
  await resetFinancialState("100.00");
  await assert.rejects(
    purchaseOfferBoost({
      businessId,
      actorUserId: userId,
      offerId,
      optionId: "BOOST_14_DAYS" as never,
      requestKey: `${prefix}:unsupported-duration`,
    }),
    BoostPricingUnavailableError,
  );

  const originalOneDayPrice = process.env.BOOST_PRICE_1D_BYN;
  delete process.env.BOOST_PRICE_1D_BYN;
  assert.equal(getConfiguredBoostOptions().some((option) => option.id === "BOOST_1_DAY"), false);
  await assert.rejects(
    purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:missing-price` }),
    BoostPricingUnavailableError,
  );

  process.env.BOOST_PRICE_1D_BYN = "0";
  assert.throws(() => getConfiguredBoostOptions(), BoostPricingUnavailableError);
  process.env.BOOST_PRICE_1D_BYN = originalOneDayPrice;

  assert.equal(await prisma.boost.count({ where: { offerId } }), 0);
  assert.equal(await prisma.billingTransaction.count({
    where: { billingAccountId: accountId, type: "FEATURE_CHARGE" },
  }), 0);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "100.00");
});

test("Boost rejects insufficient funds, foreign ownership and concurrent active duplicates", async () => {
  await resetFinancialState("4.00");
  await assert.rejects(
    purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:insufficient` }),
    BillingInsufficientFundsError,
  );
  assert.equal(await prisma.boost.count({ where: { offerId } }), 0);
  assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, type: "FEATURE_CHARGE" } }), 0);

  await assert.rejects(
    purchaseOfferBoost({ businessId: "foreign-business", actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:foreign` }),
    PaidBoostMembershipRequiredError,
  );

  await resetFinancialState("100.00");
  const concurrent = await Promise.allSettled([
    purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:boost-a` }),
    purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: `${prefix}:boost-b` }),
  ]);
  assert.equal(concurrent.filter((result) => result.status === "fulfilled").length, 1);
  const failure = concurrent.find((result) => result.status === "rejected");
  assert.ok(failure && failure.reason instanceof BoostAlreadyActiveError);
  assert.equal(await prisma.boost.count({ where: { offerId } }), 1);
  assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: accountId, type: "FEATURE_CHARGE" } }), 1);
});

test("paid Promotion is disabled and reconciliation detects divergence without fixing", async () => {
  const promotionResult = await registerPromotionActionFromUserEvent({
    userEventId: "not-persisted", eventType: "CTA_CLICK", entityType: "OFFER", entityId: offerId,
  });
  assert.deepEqual(promotionResult, { applied: false, reason: "paid_promotion_disabled" });

  await resetFinancialState("100.00");
  const matched = await reconcileBillingAccounts();
  assert.equal(matched.rows.find((row) => row.accountId === accountId)?.matched, true);
  await prisma.billingAccount.update({ where: { id: accountId }, data: { depositBalance: 99 } });
  const mismatched = await reconcileBillingAccounts();
  assert.equal(mismatched.rows.find((row) => row.accountId === accountId)?.mismatchAmount, "-1.00");
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "99.00");
});

test("a separately paid subscription stays outside the advertising deposit", async () => {
  await resetFinancialState("20.00");
  const subscriptionCharge = await prisma.billingTransaction.create({
    data: {
      billingAccountId: accountId,
      type: "SUBSCRIPTION_CHARGE",
      status: "SUCCEEDED",
      amount: new Prisma.Decimal("-59.00"),
      affectsAdvertisingDeposit: false,
      description: "Synthetic prepaid subscription",
      referenceType: BillingReferenceType.MANUAL,
      idempotencyKey: `${prefix}:paid-pro`,
    },
  });
  await debitBusinessDeposit({
    accountId,
    amount: 5,
    type: "PROMOTION_CHARGE",
    description: "Synthetic advertising charge",
  });

  const reconciliation = await reconcileBillingAccounts();
  const row = reconciliation.rows.find((entry) => entry.accountId === accountId);
  assert.equal(row?.matched, true);
  assert.equal(row?.ledgerBalance, "15.00");
  assert.equal(await recalculateDepositBalance(accountId), 15);

  await assert.rejects(debitBusinessDeposit({
    accountId,
    amount: 59,
    type: "SUBSCRIPTION_CHARGE",
    description: "Synthetic conflicting charge",
    idempotencyKey: `${prefix}:paid-pro`,
  }), BillingIdempotencyConflictError);
  await assert.rejects(getRefundPreview(subscriptionCharge.id), RefundNotAllowedError);
  await assert.rejects(createRefund({
    parentTransactionId: subscriptionCharge.id,
    amount: 1,
    currency: "BYN",
    idempotencyKey: `${prefix}:refund-pro`,
    reason: "Synthetic refund attempt",
  }), RefundNotAllowedError);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "15.00");
});

test("billing overview separates successful service charges and advertising advances", async () => {
  await resetFinancialState("0.00");
  const now = new Date("2040-01-15T09:00:00Z");
  const sameDay = new Date("2040-01-14T22:00:00Z");
  const earlier = new Date("2040-01-14T20:00:00Z");
  const common = { billingAccountId: accountId, description: "Synthetic overview entry" };

  await prisma.billingTransaction.createMany({ data: [
    { ...common, type: "DEPOSIT_TOPUP", status: "SUCCEEDED", amount: "20.00", occurredAt: sameDay },
    { ...common, type: "PROMOTION_CHARGE", status: "SUCCEEDED", amount: "-5.00", occurredAt: sameDay },
    { ...common, type: "SUBSCRIPTION_CHARGE", status: "SUCCEEDED", amount: "-59.00", occurredAt: sameDay, affectsAdvertisingDeposit: false },
    { ...common, type: "DEPOSIT_TOPUP", status: "SUCCEEDED", amount: "10.00", occurredAt: earlier },
    { ...common, type: "FEATURE_CHARGE", status: "SUCCEEDED", amount: "-8.00", occurredAt: earlier },
    { ...common, type: "SUBSCRIPTION_CHARGE", status: "FAILED", amount: "-19.00", occurredAt: sameDay },
    { ...common, type: "PROMOTION_CHARGE", status: "SUCCEEDED", amount: "-3.00", occurredAt: sameDay, affectsAdvertisingDeposit: false },
    { ...common, type: "BONUS_CREDIT", status: "SUCCEEDED", amount: "50.00", occurredAt: sameDay, affectsAdvertisingDeposit: false },
    { ...common, type: "PROMOTION_CHARGE", status: "SUCCEEDED", amount: "-1.00", occurredAt: new Date(now.getTime() + 1) },
  ] });
  await prisma.billingAccount.update({ where: { id: accountId }, data: { depositBalance: "17.00" } });

  // Event and offer purchases use FEATURE_CHARGE. Unrelated features must
  // remain in service totals without increasing the promotion subtotal.
  const boost = await prisma.boost.create({ data: {
    businessId, offerId, price: "2.50", currency: "BYN", startAt: sameDay, endAt: now,
  } });
  const charge = await prisma.billingTransaction.create({ data: {
    ...common, type: "FEATURE_CHARGE", status: "SUCCEEDED", amount: "-2.50", occurredAt: sameDay,
    referenceType: "OFFER", referenceId: boost.id,
  } });
  await prisma.boost.update({ where: { id: boost.id }, data: { billingTransactionId: charge.id } });

  const overview = await getBillingOverview(now);
  assert.equal(overview.subscriptionChargesToday, 59);
  assert.equal(overview.promotionChargesToday, 7.5);
  assert.equal(overview.subscriptionChargesThisMonth, 59);
  assert.equal(overview.promotionChargesThisMonth, 7.5);
  assert.equal(overview.successfulChargesMonth, 4);
  assert.equal(overview.serviceChargesToday, 66.5);
  assert.equal(overview.serviceChargesThisMonth, 74.5);
  assert.equal(overview.advertisingAdvancesToday, 20);
  assert.equal(overview.advertisingAdvancesThisMonth, 30);
});

test("billing overview respects exact UTC ledger boundaries in the Minsk calendar", async () => {
  await resetFinancialState("0.00");
  const now = new Date("2040-01-15T09:00:00Z");
  const common = {
    billingAccountId: accountId, description: "Synthetic period boundary",
    type: "PROMOTION_CHARGE" as const, status: "SUCCEEDED" as const, currency: "BYN",
  };
  await prisma.billingTransaction.createMany({ data: [
    { ...common, amount: "-101.00", occurredAt: new Date("2039-12-31T20:59:59.999Z") },
    { ...common, amount: "-2.00", occurredAt: new Date("2039-12-31T21:00:00Z") },
    { ...common, amount: "-4.00", occurredAt: new Date("2040-01-14T20:59:59.999Z") },
    { ...common, amount: "-8.00", occurredAt: new Date("2040-01-14T21:00:00Z") },
    { ...common, amount: "-16.00", occurredAt: now },
    { ...common, amount: "-32.00", occurredAt: new Date(now.getTime() + 1) },
    { ...common, type: "SUBSCRIPTION_RENEWAL", affectsAdvertisingDeposit: false,
      amount: "-7.00", occurredAt: new Date("2040-01-14T21:00:00Z") },
  ] });
  const overview = await getBillingOverview(now);
  assert.equal(overview.promotionChargesToday, 24);
  assert.equal(overview.promotionChargesThisMonth, 30);
  assert.equal(overview.subscriptionChargesToday, 7);
  assert.equal(overview.subscriptionChargesThisMonth, 7);
  assert.equal(overview.serviceChargesToday, 31);
  assert.equal(overview.serviceChargesThisMonth, 37);
  assert.equal(overview.successfulChargesMonth, 5);
});

test("business dashboard excludes PRO and advances from advertising spend in the selected period", async () => {
  await resetFinancialState("0.00");
  const inPeriod = new Date("2040-01-15T09:00:00Z");
  const previous = new Date("2040-01-14T09:00:00Z");
  const common = { billingAccountId: accountId, description: "Synthetic dashboard entry" };
  await prisma.billingTransaction.createMany({ data: [
    { ...common, type: "DEPOSIT_TOPUP", status: "SUCCEEDED", amount: "20.00", occurredAt: inPeriod },
    { ...common, type: "PROMOTION_CHARGE", status: "SUCCEEDED", amount: "-5.00", occurredAt: inPeriod },
    { ...common, type: "SUBSCRIPTION_CHARGE", status: "SUCCEEDED", amount: "-59.00", occurredAt: inPeriod, affectsAdvertisingDeposit: false },
    { ...common, type: "LEAD_CHARGE", status: "SUCCEEDED", amount: "-2.50", occurredAt: inPeriod },
    { ...common, type: "LEAD_CHARGE", status: "SUCCEEDED", amount: "-15.00", occurredAt: previous },
    { ...common, type: "LEAD_CHARGE", status: "PENDING", amount: "-3.00", occurredAt: inPeriod },
  ] });
  const workspace = await getBusinessWorkspaceData({
    businessId, userId,
    dateRange: { start: new Date("2040-01-15T00:00:00Z"), end: inPeriod },
  });
  assert.equal(workspace.periodSpend, 7.5);
  assert.equal(workspace.periodLeadCount, 1);
});

test("decimal credit limit permits exact boundary debit", async () => {
  await resetFinancialState("0.10");
  await prisma.billingAccount.update({ where: { id: accountId }, data: { creditLimit: new Prisma.Decimal("0.20") } });
  await debitBusinessDeposit({ accountId, amount: 0.30, type: "FEATURE_CHARGE", description: "exact boundary" });
  const account = await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } });
  assert.equal(account.depositBalance.toFixed(2), "-0.20");
});

test("suspended account rejects new service debit without changing balance", async () => {
  await resetFinancialState("10.00");
  await suspendBillingAccount(accountId, "test");
  try {
    await assert.rejects(debitBusinessDeposit({ accountId, amount: 1, type: "PROMOTION_CHARGE", description: "blocked" }), /not active/);
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } });
    assert.equal(account.depositBalance.toFixed(2), "10.00");
  } finally {
    await reactivateBillingAccount(accountId);
  }
});

test("reconciliation and concurrent credit preserve ledger balance", async () => {
  await resetFinancialState("0.10");
  await Promise.all([
    recalculateDepositBalance(accountId),
    creditBusinessDeposit({ accountId, amount: 0.20, description: "concurrent credit" }),
  ]);
  const account = await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } });
  assert.equal(account.depositBalance.toFixed(2), "0.30");
});

test("fractional partial refunds exhaust the original debit exactly", async () => {
  await resetFinancialState("1.00");
  const debit = await debitBusinessDeposit({ accountId, amount: 0.30, type: "FEATURE_CHARGE", description: "fractional debit" });
  await createRefund({ parentTransactionId: debit.id, amount: 0.10, currency: "BYN", idempotencyKey: `${prefix}:fractional-a`, reason: "partial" });
  const result = await createRefund({ parentTransactionId: debit.id, amount: 0.20, currency: "BYN", idempotencyKey: `${prefix}:fractional-b`, reason: "remaining" });
  assert.equal(result.refundSummaryAfter.availableAmount, 0);
  assert.equal(result.refundSummaryAfter.canRefund, false);
});

test("paid Boost replay remains idempotent after server price changes or disablement", async () => {
  await resetFinancialState("100.00");
  const key = `${prefix}:historic-price-replay`;
  const originalPrice = process.env.BOOST_PRICE_1D_BYN;
  try {
    const created = await purchaseOfferBoost({
      businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: key,
    });
    process.env.BOOST_PRICE_1D_BYN = "9.00";
    const changed = await purchaseOfferBoost({
      businessId, actorUserId: managerId, offerId, optionId: "BOOST_1_DAY", requestKey: key,
    });
    assert.equal(changed.idempotentReplay, true);
    assert.equal(changed.boost.id, created.boost.id);
    delete process.env.BOOST_PRICE_1D_BYN;
    const disabled = await purchaseOfferBoost({
      businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: key,
    });
    assert.equal(disabled.idempotentReplay, true);
    await assert.rejects(
      purchaseOfferBoost({
        businessId, actorUserId: foreignOwnerId, offerId, optionId: "BOOST_1_DAY", requestKey: key,
      }),
      PaidBoostMembershipRequiredError,
    );
    assert.equal(await prisma.boost.count({ where: { offerId } }), 1);
    assert.equal(await prisma.billingTransaction.count({
      where: { billingAccountId: accountId, type: "FEATURE_CHARGE" },
    }), 1);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "95.00");
  } finally {
    if (originalPrice === undefined) delete process.env.BOOST_PRICE_1D_BYN;
    else process.env.BOOST_PRICE_1D_BYN = originalPrice;
  }
});

test("paid Boost allows active OWNER and MANAGER, but rejects inactive or cross-business actors", async () => {
  await resetFinancialState("100.00");
  const ownerKey = `${prefix}:owner-paid`;
  await purchaseOfferBoost({ businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY", requestKey: ownerKey });
  // Same-business MANAGER may replay a valid key without an additional debit.
  const replay = await purchaseOfferBoost({
    businessId, actorUserId: managerId, offerId, optionId: "BOOST_1_DAY", requestKey: ownerKey,
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(await prisma.billingTransaction.count({
    where: { billingAccountId: accountId, type: "FEATURE_CHARGE" },
  }), 1);

  await prisma.boost.deleteMany({ where: { offerId } });
  // An active MANAGER can also perform a new paid purchase through the service.
  const managerPurchase = await purchaseOfferBoost({
    businessId, actorUserId: managerId, offerId, optionId: "BOOST_1_DAY",
    requestKey: `${prefix}:manager-offer`,
  });
  assert.equal(managerPurchase.idempotentReplay, false);
  // A member of another business cannot spend this deposit or replay its key.
  await assert.rejects(
    purchaseOfferBoost({
      businessId, actorUserId: foreignOwnerId, offerId, optionId: "BOOST_1_DAY",
      requestKey: `${prefix}:manager-offer`,
    }),
    PaidBoostMembershipRequiredError,
  );
  await prisma.businessMember.updateMany({ where: { businessId, userId: managerId }, data: { isActive: false } });
  try {
    await assert.rejects(
      purchaseOfferBoost({
        businessId, actorUserId: managerId, offerId, optionId: "BOOST_1_DAY",
        requestKey: `${prefix}:manager-offer`,
      }),
      PaidBoostMembershipRequiredError,
    );
  } finally {
    await prisma.businessMember.updateMany({ where: { businessId, userId: managerId }, data: { isActive: true } });
  }
  await prisma.businessMember.updateMany({ where: { businessId, userId }, data: { isActive: false } });
  try {
    await assert.rejects(
      purchaseOfferBoost({
        businessId, actorUserId: userId, offerId, optionId: "BOOST_1_DAY",
        requestKey: `${prefix}:inactive-owner`,
      }),
      PaidBoostMembershipRequiredError,
    );
  } finally {
    await prisma.businessMember.updateMany({ where: { businessId, userId }, data: { isActive: true } });
  }
  assert.equal(await prisma.boost.count({ where: { offerId } }), 1);
  assert.equal(await prisma.billingTransaction.count({
    where: { billingAccountId: accountId, type: "FEATURE_CHARGE" },
  }), 2);
  assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: accountId } })).depositBalance.toFixed(2), "90.00");
});
