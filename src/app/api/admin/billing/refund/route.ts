import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import {
  createRefund,
  RefundAmountExceedsAvailableError,
  RefundNotAllowedError,
} from "@/server/services/billing/billingTransaction.service";
import { refundTransactionSchema } from "@/lib/validation/billing";
import { BillingIdempotencyConflictError } from "@/server/services/billing/billingAccount.service";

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
    const validation = refundTransactionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.issues },
        { status: 400 }
      );
    }

    const { transactionId, amount, currency, idempotencyKey, reason, note } = validation.data;

    // Create refund with admin metadata (service handles all validation and atomicity)
    const refundReason = note ? `${reason} (${note})` : reason;
    const result = await createRefund({
      parentTransactionId: transactionId,
      amount,
      currency,
      idempotencyKey,
      reason: refundReason,
      audit: { actorId: user.id, reason, note },
      metadata: {
        reason,
        note,
        adminId: user.id,
        adminEmail: user.email,
        timestamp: new Date().toISOString(),
      },
    });

    return NextResponse.json({
      success: true,
      refund: {
        id: result.refund.id,
        amount: result.refund.amount.toNumber(),
        parentTransactionId: transactionId,
      },
      summary: result.refundSummaryAfter,
      idempotentReplay: result.idempotentReplay,
    });
  } catch (error: unknown) {
    if (error instanceof BillingIdempotencyConflictError) {
      return NextResponse.json({ error: error.code }, { status: 409 });
    }
    
    if (error instanceof RefundAmountExceedsAvailableError) {
      return NextResponse.json(
        {
          error: "Refund amount exceeds available refundable amount",
          originalAmount: error.originalAmount,
          refundedAmount: error.refundedAmount,
          availableAmount: error.availableAmount,
          requestedAmount: error.requestedAmount,
        },
        { status: 400 }
      );
    }

    if (error instanceof RefundNotAllowedError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to create refund" },
      { status: 500 }
    );
  }
}
