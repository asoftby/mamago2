import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { InvoiceError, type InvoiceErrorCode, issueInvoice } from "@/server/services/billing/billingDocuments.service";

const STATUS: Record<InvoiceErrorCode, number> = {
  FORBIDDEN: 403, INVALID_REQUEST: 400, REQUISITES_INCOMPLETE: 409, TERMS_CHANGED: 409, TOO_MANY_OPEN: 409, CONFLICT: 409,
};

/** The owner accepts the current offer and receives an invoice for PRO. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const rejection = requireSameOriginJsonMutation(request);
  if (rejection) return rejection;
  const limit = await checkRateLimit(`billing_invoice:${user.id}`, 10, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "TOO_MANY_REQUESTS" }, { status: 429 });
  try {
    return NextResponse.json(await issueInvoice(await request.json().catch(() => null), user.id));
  } catch (error) {
    if (error instanceof InvoiceError) return NextResponse.json({ error: error.code }, { status: STATUS[error.code] });
    throw error;
  }
}
