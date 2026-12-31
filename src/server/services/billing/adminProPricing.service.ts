import "server-only";

import prisma from "@/lib/prisma";
import { BILLING_CURRENCY, normalizeFinancialAmount } from "@/lib/billing/money";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { z } from "zod";
import { PRO_SALE_CODES } from "@/lib/billing/proTerms";

export const PRO_PRICING_CODES = PRO_SALE_CODES;
const decimal = z.string().regex(/^\d{1,7}(?:\.\d{1,2})?$/);
export const proPriceChangeSchema = z.object({
  planId: z.string().min(1).max(128),
  expectedPrice: decimal,
  price: decimal,
  expectedUpdatedAt: z.string().datetime(),
  reason: z.string().trim().min(1).max(500),
}).strict();

export class ProPricingError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INVALID_PRICE") {
    super(code);
    this.name = "ProPricingError";
  }
}

export async function changeProPrice(raw: z.infer<typeof proPriceChangeSchema>, actorId: string) {
  const parsed = proPriceChangeSchema.safeParse(raw);
  if (!parsed.success) throw new ProPricingError("INVALID_PRICE");
  const input = parsed.data;
  const price = normalizeFinancialAmount(input.price);
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: actorId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
    if (!actor) throw new ProPricingError("FORBIDDEN");
    // Serialize updates and preserve the original audit value.
    await tx.$queryRaw`SELECT id FROM "Plan" WHERE id = ${input.planId} FOR NO KEY UPDATE`;
    const plan = await tx.plan.findFirst({
      where: { id: input.planId, code: { in: [...PRO_PRICING_CODES] }, currency: BILLING_CURRENCY },
      select: { id: true, code: true, price: true, updatedAt: true },
    });
    if (!plan) throw new ProPricingError("NOT_FOUND");
    if (plan.updatedAt.toISOString() !== input.expectedUpdatedAt || !plan.price.equals(input.expectedPrice)) {
      throw new ProPricingError("CONFLICT");
    }
    if (plan.price.equals(price)) return { price: plan.price.toFixed(2), updatedAt: plan.updatedAt.toISOString(), changed: false };
    const updated = await tx.plan.update({
      where: { id: plan.id }, data: { price }, select: { price: true, updatedAt: true },
    });
    await logAdminAudit({
      actorId, actorRole: "ADMIN", action: "PRO_PRICE_CHANGED", entityType: "PLAN", entityId: plan.id,
      before: { price: plan.price.toFixed(2) }, after: { price: updated.price.toFixed(2) },
      reason: input.reason, metadata: { planCode: plan.code, currency: BILLING_CURRENCY },
    }, tx);
    return { price: updated.price.toFixed(2), updatedAt: updated.updatedAt.toISOString(), changed: true };
  });
}
