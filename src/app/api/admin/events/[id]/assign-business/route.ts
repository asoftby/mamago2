import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { assignEventBusiness } from "@/server/services/eventBusinessAssignment.service";

const schema = z.object({
  businessId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(5).max(1000),
  expectedBusinessId: z.string().trim().min(1).max(128).nullable(),
});

/** Explicit administrator-only assignment; never rewrites existing bookings. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_ASSIGNMENT" }, { status: 400 });
  const { id } = await params;
  const result = await assignEventBusiness({
    eventId: id,
    businessId: parsed.data.businessId,
    expectedBusinessId: parsed.data.expectedBusinessId,
    reason: parsed.data.reason,
    actorId: user.id,
  });
  if (!result.ok) {
    const httpStatus = {
      FORBIDDEN: 403,
      BUSINESS_NOT_ELIGIBLE: 409,
      EVENT_NOT_FOUND: 404,
      ASSIGNMENT_CONFLICT: 409,
    }[result.code];
    return NextResponse.json({ error: result.code }, { status: httpStatus });
  }
  return NextResponse.json({ success: true, changed: result.changed });
}
