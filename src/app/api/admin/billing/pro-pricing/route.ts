import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { InvalidFinancialAmountError } from "@/lib/billing/money";
import { changeProPrice, ProPricingError, proPriceChangeSchema } from "@/server/services/billing/adminProPricing.service";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const rejection = requireSameOriginJsonMutation(request);
  if (rejection) return rejection;
  const parsed = proPriceChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_PRICE" }, { status: 400 });
  try {
    return NextResponse.json(await changeProPrice(parsed.data, user.id));
  } catch (error) {
    if (error instanceof InvalidFinancialAmountError) return NextResponse.json({ error: "INVALID_PRICE" }, { status: 400 });
    if (error instanceof ProPricingError) {
      const status = { FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, INVALID_PRICE: 400 }[error.code];
      return NextResponse.json({ error: error.code }, { status });
    }
    throw error;
  }
}
