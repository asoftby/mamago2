import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { manuallyAssignPlaceOwner } from "@/server/services/placeClaim.service";

const schema = z.object({ businessId: z.string().trim().min(1).max(128) });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_BUSINESS_ID" }, { status: 400 });

  const { id } = await params;
  const result = await manuallyAssignPlaceOwner(id, parsed.data.businessId, user.id);
  if (!result.ok) {
    const httpStatus = {
      FORBIDDEN: 403,
      BUSINESS_NOT_ELIGIBLE: 409,
      PLACE_NOT_FOUND: 404,
      PLACE_ALREADY_OWNED: 409,
    }[result.code];
    return NextResponse.json({ error: result.code }, { status: httpStatus });
  }
  return NextResponse.json({ success: true, message: "Business owner assigned successfully", changed: result.changed });
}
