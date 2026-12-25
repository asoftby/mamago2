import "server-only";

import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { ensureBillingAccountForBusiness } from "./billingAccount.service";

export const adminProTrialSchema = z.object({
  businessId: z.string().min(1).max(128),
  requestId: z.string().uuid(),
  days: z.number().int().min(1).max(365),
  reason: z.string().trim().min(1).max(500),
}).strict();

export class AdminProTrialError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT") {
    super(code);
    this.name = "AdminProTrialError";
  }
}

// A free entitlement, never a payment or advertising credit.
export async function grantAdminProTrial(raw: z.infer<typeof adminProTrialSchema>, actorId: string) {
  const parsed = adminProTrialSchema.safeParse(raw);
  if (!parsed.success) throw new AdminProTrialError("INVALID");
  const input = parsed.data;
  const id = `protrial_${createHash("sha256").update(`${input.businessId}:${input.requestId}`).digest("hex")}`;
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({ where: { id: actorId, role: "ADMIN", status: "ACTIVE", deletedAt: null }, select: { id: true } });
    if (!actor) throw new AdminProTrialError("FORBIDDEN");
    const businesses = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Business" WHERE id = ${input.businessId} AND "operationalStatus" = 'ACTIVE' FOR NO KEY UPDATE
    `;
    if (!businesses.length) throw new AdminProTrialError("NOT_FOUND");
    const previous = await tx.subscription.findUnique({ where: { id }, include: { billingAccount: { select: { businessId: true } } } });
    if (previous) {
      const meta = previous.metadata;
      if (previous.billingAccount.businessId !== input.businessId || !meta || typeof meta !== "object" || Array.isArray(meta) || meta.source !== "ADMIN_PRO_TRIAL" || meta.days !== input.days || meta.reason !== input.reason || meta.actorId !== actorId || typeof meta.grantedUntil !== "string") throw new AdminProTrialError("CONFLICT");
      return { subscriptionId: id, trialUntil: meta.grantedUntil, replay: true };
    }
    const now = new Date();
    const account = await ensureBillingAccountForBusiness(input.businessId, tx);
    if (account.status !== "ACTIVE" || account.currency !== "BYN") throw new AdminProTrialError("CONFLICT");
    // Fail closed on any existing or scheduled non-expired entitlement, including legacy plans.
    const existing = await tx.subscription.findFirst({ where: { billingAccountId: account.id, status: { in: ["ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"] }, currentPeriodEnd: { gt: now } }, select: { id: true } });
    if (existing) throw new AdminProTrialError("CONFLICT");
    const plan = await tx.plan.findFirst({ where: { code: "business_pro", isActive: true, currency: "BYN", price: { gt: 0 } }, select: { id: true } });
    if (!plan) throw new AdminProTrialError("NOT_FOUND");
    const until = new Date(now.getTime() + input.days * 86_400_000);
    await tx.subscription.create({ data: {
      id, billingAccountId: account.id, planId: plan.id, status: "TRIALING", currentPeriodStart: now, currentPeriodEnd: until,
      trialStart: now, trialEnd: until, autoRenew: false,
      metadata: { source: "ADMIN_PRO_TRIAL", days: input.days, reason: input.reason, actorId, grantedUntil: until.toISOString() },
    } });
    await logAdminAudit({ actorId, actorRole: "ADMIN", action: "PRO_TRIAL_GRANTED", entityType: "SUBSCRIPTION", entityId: id,
      before: { trialUntil: null }, after: { trialUntil: until.toISOString(), status: "TRIALING" }, reason: input.reason,
      metadata: { businessId: input.businessId, days: input.days, paid: false },
    }, tx);
    return { subscriptionId: id, trialUntil: until.toISOString(), replay: false };
  });
}
