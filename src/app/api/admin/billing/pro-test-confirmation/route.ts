import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { InvalidFinancialAmountError } from "@/lib/billing/money";
import { confirmTestProPayment, isTestProConfirmationEnabled, TestProConfirmationError } from "@/server/services/billing/testProConfirmation.service";

const inputSchema = z.object({
  businessId: z.string().min(1).max(128),
  planId: z.string().min(1).max(128),
  paymentReference: z.string().min(19).max(99),
  amount: z.string().regex(/^\d{1,7}(?:\.\d{1,2})?$/),
  currency: z.literal("BYN"),
}).strict();

export async function POST(request: NextRequest) {
  if (!isTestProConfirmationEnabled()) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_PAYMENT" }, { status: 400 });

  try {
    return NextResponse.json(await confirmTestProPayment(parsed.data, user.id));
  } catch (error) {
    if (error instanceof InvalidFinancialAmountError) {
      return NextResponse.json({ error: "INVALID_PAYMENT" }, { status: 400 });
    }
    if (error instanceof TestProConfirmationError) {
      const status = error.code === "CONFLICT" ? 409 : error.code === "INVALID_PAYMENT" ? 400 : 404;
      return NextResponse.json({ error: error.code }, { status });
    }
    throw error;
  }
}
