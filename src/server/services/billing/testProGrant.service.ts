import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { BILLING_CURRENCY } from "@/lib/billing/money";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { ensureBillingAccountForBusiness } from "./billingAccount.service";
import { PRO_PRICING_CODES } from "./adminProPricing.service";
import { isTestProConfirmationEnabled } from "./testProConfirmation.service";

export const testProGrantSchema = z.object({
  businessId: z.string().min(1).max(128),
  planId: z.string().min(1).max(128),
  requestId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
  endsAt: z.string().datetime(),
}).strict();

export class TestGrantConflict extends Error {}

export async function grantTestPro(input: z.infer<typeof testProGrantSchema>, actorId: string) {
  if (!isTestProConfirmationEnabled()) throw new TestGrantConflict();
  const id = "grantqa_" + createHash("sha256").update(input.requestId).digest("hex");
  const until = new Date(input.endsAt);
  return prisma.$transaction(async tx => {
    // Same lock order as confirmation of a paid PRO period.
    const businesses = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Business"
      WHERE id = ${input.businessId} AND "operationalStatus" = 'ACTIVE'
        AND EXISTS (SELECT 1 FROM "User" WHERE id = ${actorId} AND role = 'ADMIN' AND status = 'ACTIVE' AND "deletedAt" IS NULL)
      FOR NO KEY UPDATE
    `;
    if (!businesses.length) throw new TestGrantConflict();
    const previous = await tx.subscription.findUnique({
      where: { id }, select: { planId: true, currentPeriodEnd: true, metadata: true, billingAccount: { select: { businessId: true } } },
    });
    if (previous) {
      const data = previous.metadata;
      if (previous.billingAccount.businessId !== input.businessId || previous.planId !== input.planId ||
          previous.currentPeriodEnd.getTime() !== until.getTime() || !data || typeof data !== "object" ||
          Array.isArray(data) || data.actorId !== actorId || data.reason !== input.reason || data.synthetic !== true) {
        throw new TestGrantConflict();
      }
      return { id, replay: true };
    }
    const now = new Date();
    if (!Number.isFinite(until.getTime()) || until <= now) throw new TestGrantConflict();
    const plan = await tx.plan.findFirst({
      where: { id: input.planId, code: { in: [...PRO_PRICING_CODES] }, currency: BILLING_CURRENCY, isActive: true, price: { gt: 0 } },
      select: { id: true },
    });
    if (!plan) throw new TestGrantConflict();
    const account = await ensureBillingAccountForBusiness(input.businessId, tx);
    if (account.currency !== BILLING_CURRENCY || account.status !== "ACTIVE") throw new TestGrantConflict();
    const overlap = await tx.subscription.findFirst({
      where: { billingAccountId: account.id, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] },
        currentPeriodStart: { lt: until }, currentPeriodEnd: { gt: now } },
      select: { id: true },
    });
    if (overlap) throw new TestGrantConflict();
    await tx.subscription.create({ data: {
      id, planId: plan.id, billingAccountId: account.id, status: "TRIALING", autoRenew: false,
      currentPeriodStart: now, currentPeriodEnd: until, trialStart: now, trialEnd: until,
      metadata: { synthetic: true, actorId, reason: input.reason },
    }, select: { id: true } }).catch((error: unknown) => {
      // Concurrent requests for different businesses hold different business locks.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new TestGrantConflict();
      }
      throw error;
    });
    await logAdminAudit({
      actorId, actorRole: "ADMIN", action: "TEST_PRO_GRANTED", entityType: "SUBSCRIPTION", entityId: id,
      reason: input.reason, after: { planId: plan.id, startsAt: now.toISOString(), endsAt: until.toISOString() },
      metadata: { businessId: input.businessId, synthetic: true },
    }, tx);
    return { id, replay: false };
  });
}
