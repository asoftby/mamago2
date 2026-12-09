import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { changeExternalParticipation } from "@/server/services/planExternalParticipation.service";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body.activityId !== "string" || !body.activityId || body.activityId.length > 128 || typeof body.planItemId !== "string" || body.planItemId.length > 128 || typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !["click", "yes", "undo"].includes(body.action) || (body.startsAt !== undefined && body.startsAt !== null && (typeof body.startsAt !== "string" || !Number.isFinite(Date.parse(body.startsAt))))) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const applied = await changeExternalParticipation({ userId: user.id, planItemId: body.planItemId, activityId: body.activityId, date: body.date, startsAt: body.startsAt, action: body.action });
  return NextResponse.json({ applied }, { status: applied ? 200 : 409 });
}
