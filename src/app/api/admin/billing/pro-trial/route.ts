import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { adminProTrialSchema, AdminProTrialError, grantAdminProTrial } from "@/server/services/billing/adminProTrial.service";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = adminProTrialSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID" }, { status: 400 });
  try {
    return NextResponse.json(await grantAdminProTrial(parsed.data, user.id));
  } catch (error) {
    if (error instanceof AdminProTrialError) {
      return NextResponse.json({ error: error.code }, { status: { FORBIDDEN: 403, NOT_FOUND: 404, INVALID: 400, CONFLICT: 409 }[error.code] });
    }
    throw error;
  }
}
