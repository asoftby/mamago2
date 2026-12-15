import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import {
  BillingInsufficientFundsError,
  BillingIdempotencyConflictError,
  debitBusinessDepositWithResult,
  getBillingAccountByBusinessId,
} from "@/server/services/billing/billingAccount.service";
import { BillingReferenceType, BillingTransactionType } from "@prisma/client";
import { debitDepositSchema } from "@/lib/validation/billing";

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
    const validation = debitDepositSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.issues },
        { status: 400 }
      );
    }

    const { businessId, amount, currency, idempotencyKey, reason, note, allowNegative } = validation.data;

    // Get billing account
    const account = await getBillingAccountByBusinessId(businessId);

    if (!account) {
      return NextResponse.json(
        { error: "Billing account not found" },
        { status: 404 }
      );
    }

    // Create debit transaction (service handles balance check and atomicity)
    try {
      const result = await debitBusinessDepositWithResult({
        accountId: account.id,
        amount,
        idempotencyKey,
        type: BillingTransactionType.MANUAL_ADJUSTMENT,
        description: `Ручное списание депозита администратором: ${reason}`,
        referenceType: BillingReferenceType.MANUAL,
        metadata: {
          reason,
          note,
          adminId: user.id,
          adminEmail: user.email,
          allowNegative,
          timestamp: new Date().toISOString(),
          currency,
          idempotencyKey,
        },
        allowNegative,
      }, { actorId: user.id, businessId, reason, note });

      return NextResponse.json({
        success: true,
        transaction: {
          id: result.transaction.id,
          amount: result.transaction.amount.toNumber(),
          newBalance: result.balance,
          idempotentReplay: result.idempotentReplay,
        },
      });
    } catch (error: unknown) {
      if (error instanceof BillingInsufficientFundsError) {
        return NextResponse.json(
          { 
            error: "Insufficient balance",
            currentBalance: error.currentBalance,
            creditLimit: error.creditLimit,
            availableBalance: error.availableBalance,
            requestedAmount: error.requestedAmount,
            shortfall: error.shortfall,
          },
          { status: 400 }
        );
      }
      throw error;
    }
  } catch (error: unknown) {
    if (error instanceof BillingIdempotencyConflictError) {
      return NextResponse.json({ error: error.code }, { status: 409 });
    }
    console.error("Debit deposit failed");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
