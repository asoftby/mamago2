import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { getTrustedClientIp } from "@/lib/security/clientIp";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { BookingNotFoundError, BookingValidationError, createPublicClassRequest, NewRequestsPausedError } from "@/server/services/booking/booking.service";

const requestSchema = z.object({
  classGroupId: z.string().trim().min(1).max(128).optional(),
  classTariffId: z.string().trim().min(1).max(128).optional(),
  childId: z.string().trim().min(1).max(128).optional(),
  childName: z.string().trim().max(80).optional(),
  childAge: z.number().int().min(0).max(18).optional(),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requestedTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  customerName: z.string().trim().min(1).max(150),
  customerPhone: z.string().trim().min(7).max(20),
  customerEmail: z.string().trim().email().max(200).optional(),
  customerComment: z.string().trim().max(2000).optional(),
  idempotencyKey: z.string().uuid(),
}).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = getTrustedClientIp(request) ?? "unknown";
  const limit = await checkRateLimit(`class_request:${ip}`, 10, 10 * 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "Слишком много попыток. Попробуйте позже" }, { status: 429 });

  const payload = requestSchema.safeParse(await request.json().catch(() => null));
  if (!payload.success) {
    return NextResponse.json({ error: "Проверьте данные заявки", details: payload.error.issues }, { status: 400 });
  }
  const { id } = await params;
  const user = await getCurrentUser();
  try {
    const result = await createPublicClassRequest({ ...payload.data, offerId: id, userId: user?.id ?? null });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof NewRequestsPausedError) return NextResponse.json({ error: error.message }, { status: 503 });
    if (error instanceof BookingNotFoundError) return NextResponse.json({ error: error.message }, { status: 404 });
    if (error instanceof BookingValidationError) {
      return NextResponse.json({ error: error.message, field: error.field }, { status: 400 });
    }
    console.error("[class-request] failed", error);
    return NextResponse.json({ error: "Не удалось отправить заявку" }, { status: 500 });
  }
}
