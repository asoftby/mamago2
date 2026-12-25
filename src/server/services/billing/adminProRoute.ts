import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { InvalidFinancialAmountError } from "@/lib/billing/money";
import { AdminProError, type AdminProErrorCode } from "./adminPro.service";

const STATUS: Record<AdminProErrorCode, number> = {
  NOT_FOUND: 404, INVALID_REQUEST: 400, FUTURE_DOCUMENT: 400,
  PLAN_UNAVAILABLE: 409, AMOUNT_MISMATCH: 409, ACCOUNT_UNAVAILABLE: 409, CONFLICT: 409,
  INVOICE_UNAVAILABLE: 409, PERIOD_NOT_FINISHED: 409,
};

/** Shared boundary of administrator PRO mutations. The service validates the body itself. */
export async function handleAdminProMutation<Input>(
  request: NextRequest,
  mutate: (input: Input, actorId: string) => Promise<object>,
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const rejection = requireSameOriginJsonMutation(request);
  if (rejection) return rejection;
  try {
    return NextResponse.json(await mutate(await request.json().catch(() => null), user.id));
  } catch (error) {
    if (error instanceof InvalidFinancialAmountError) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    if (error instanceof AdminProError) return NextResponse.json({ error: error.code }, { status: STATUS[error.code] });
    throw error;
  }
}
