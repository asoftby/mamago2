import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import {
  BillingIdempotencyConflictError,
  creditBusinessDepositResultInTx,
  ensureBillingAccountForBusiness,
} from "@/server/services/billing/billingAccount.service";
import { creditDepositSchema } from "@/lib/validation/billing";
import prisma from "@/lib/prisma";
import { BillingReferenceType } from "@prisma/client";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();

    if (!user || user.role !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rejection = requireSameOriginJsonMutation(request);
    if (rejection) return rejection;

    const body = await request.json();
    
    // Validate with Zod
    const validation = creditDepositSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.issues },
        { status: 400 }
      );
    }

    const { businessId, amount, currency, idempotencyKey, reason, note } = validation.data;

    const result = await prisma.$transaction(async tx => {
      // Serialize first deposits as well as deposits to an existing account.
      const [business] = await tx.$queryRaw<{ id: string; name: string }[]>`
        SELECT id, name FROM "Business" WHERE id = ${businessId} FOR NO KEY UPDATE
      `;
      if (!business) return null;
      const existing = await tx.billingAccount.findUnique({ where: { businessId }, select: { id: true } });
      const account = existing ?? await ensureBillingAccountForBusiness(businessId, tx);
      const { transaction, idempotentReplay, balance: depositBalance } = await creditBusinessDepositResultInTx(tx, {
        accountId: account.id, amount, idempotencyKey,
        description: `Ручное начисление депозита администратором: ${reason}`,
        referenceType: BillingReferenceType.MANUAL,
        metadata: {
          reason, note, adminId: user.id, adminEmail: user.email,
          timestamp: new Date().toISOString(), currency, idempotencyKey,
          ...(!existing ? { firstTopUp: true } : {}),
        },
      });
      if (!idempotentReplay) await logAdminAudit({
        actorId: user.id, actorRole: user.role, action: "BILLING_MANUAL_CREDIT",
        entityType: "BILLING_TRANSACTION", entityId: transaction.id,
        before: { balance: depositBalance.minus(transaction.amount).toNumber() },
        after: { balance: depositBalance.toNumber(), transactionAmount: transaction.amount.toNumber() },
        reason, metadata: {
          note: note || null, businessId, businessName: business.name,
          billingAccountId: account.id, billingAccountCreated: !existing,
        },
      }, tx);
      return {
        success: true, accountCreated: !existing,
        transaction: {
          id: transaction.id, amount: transaction.amount.toNumber(),
          newBalance: depositBalance.toNumber(), idempotentReplay,
        },
      };
    });
    if (!result) return NextResponse.json({ error: "Business not found" }, { status: 404 });
    return NextResponse.json(result);
  } catch (error: unknown) {
    if (error instanceof BillingIdempotencyConflictError) {
      return NextResponse.json({ error: error.code }, { status: 409 });
    }
    console.error("Credit deposit failed");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
