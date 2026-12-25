import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getHallMediaInputError } from "@/lib/offers/partyOfferMedia";

export const runtime = "nodejs";

const url = z.string().trim().min(1).max(2048);
const mediaSchema = z.object({
  coverImage: url.nullable(),
  galleryImages: z.array(url).max(50),
  videoUrls: z.array(url).max(20),
}).strict();

type Context = { params: Promise<{ id: string }> };

/**
 * Hall media (cover, gallery, video links). Own resource only.
 * Media does not affect availability, so it is saved independently of the
 * schedule editor and of future bookings, and does not bump updatedAt
 * (the schedule editor's optimistic lock stays valid).
 */
export async function PUT(request: NextRequest, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
  const business = await getMyBusiness(user.id);
  if (!business || business.operationalStatus !== "ACTIVE")
    return NextResponse.json({ error: "Бизнес недоступен" }, { status: 403 });
  const { id } = await params;
  let raw: unknown;
  try { raw = await request.json(); }
  catch { return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 }); }
  const parsed = mediaSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Некорректные фото или ссылки" }, { status: 422 });
  const input = parsed.data;
  const inputError = getHallMediaInputError(input);
  if (inputError) return NextResponse.json({ error: inputError, code: "INVALID_HALL_MEDIA" }, { status: 422 });
  const galleryImages = [...new Set(input.galleryImages)].filter((item) => item !== input.coverImage);
  const videoUrls = [...new Set(input.videoUrls)];
  try {
    const updated = await prisma.$executeRaw`
      UPDATE "BookingUnit"
      SET "coverImage" = ${input.coverImage}, "galleryImages" = ${galleryImages}, "videoUrls" = ${videoUrls}
      WHERE "id" = ${id} AND "businessId" = ${business.id}
    `;
    if (updated !== 1) return NextResponse.json({ error: "Ресурс не найден" }, { status: 404 });
    return NextResponse.json({ media: { coverImage: input.coverImage, galleryImages, videoUrls } },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    console.error("[booking-unit-media] update failed");
    return NextResponse.json({ error: "Не удалось сохранить фото зала" }, { status: 500 });
  }
}
