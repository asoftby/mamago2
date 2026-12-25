import { NextRequest, NextResponse } from "next/server";
import { loadGuestPlanItems } from "@/server/services/manualPlanEntry.service";
import { GUEST_PLAN_LIMIT, type GuestPlanEntry } from "@/lib/my-plan/guestPlan";

/** Карточки для плана гостя. Только чтение опубликованных событий, вход не нужен. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { entries?: unknown } | null;
  const entries = (Array.isArray(body?.entries) ? body.entries : [])
    .slice(0, GUEST_PLAN_LIMIT)
    .filter((e): e is GuestPlanEntry =>
      typeof e?.activityId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e?.date) &&
      (e.timeSlotId == null || typeof e.timeSlotId === "string"));
  return NextResponse.json({ items: await loadGuestPlanItems(entries) });
}
