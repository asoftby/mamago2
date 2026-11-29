import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import {
  BirthdayPlacementError,
  setBirthdayPlacementByAdmin,
} from "@/server/offers/birthdayPlacementModeration";

const bodySchema = z.object({
  action: z.enum(["APPROVE", "WITHDRAW"]),
  reason: z.string().trim().max(500).optional().nullable(),
}).strict();

/** Admin/moderator: approve or withdraw an Offer from «Праздники» (LX-01). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
  }
  const { id } = await params;
  try {
    const result = await setBirthdayPlacementByAdmin({
      offerId: id,
      actor: { id: user.id, role: user.role },
      action: parsed.data.action,
      reason: parsed.data.reason,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof BirthdayPlacementError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error("[admin] birthday placement failed", error);
    return NextResponse.json({ error: "Не удалось изменить размещение" }, { status: 500 });
  }
}
