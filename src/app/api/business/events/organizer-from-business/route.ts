import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import prisma from "@/lib/prisma";

/**
 * GET /api/business/events/organizer-from-business
 * 
 * Получить организатора на основе бизнес-профиля текущего пользователя.
 * Если организатор для этого бизнеса уже существует - вернуть его.
 * Если нет - вернуть данные бизнеса для создания организатора.
 *
 * `lastUsedOrganizer` — организатор последнего события этого бизнеса.
 * Визард создания подставляет его по умолчанию, чтобы партнёр вводил
 * организатора один раз. Один индексированный запрос (Activity.businessId).
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Получаем бизнес-профиль пользователя
    const business = await getMyBusiness(user.id);
    
    if (!business) {
      return NextResponse.json(
        { hasBusinessProfile: false, organizer: null, lastUsedOrganizer: null },
        { status: 200 }
      );
    }

    const organizerSelect = {
      id: true,
      name: true,
      unp: true,
      phone: true,
      website: true,
      instagram: true,
      linkedBusinessId: true,
    } as const;

    // Проверяем есть ли уже организатор для этого бизнеса
    const [existingOrganizer, lastEvent] = await Promise.all([
      prisma.organizer.findFirst({
        where: {
          linkedBusinessId: business.id,
        },
        select: organizerSelect,
      }),
      prisma.activity.findFirst({
        where: {
          businessId: business.id,
          type: "EVENT",
          organizerId: { not: null },
        },
        orderBy: { updatedAt: "desc" },
        select: { organizer: { select: organizerSelect } },
      }),
    ]);
    const lastUsedOrganizer = lastEvent?.organizer ?? null;

    if (existingOrganizer) {
      return NextResponse.json({
        hasBusinessProfile: true,
        organizer: existingOrganizer,
        lastUsedOrganizer,
        business: {
          id: business.id,
          name: business.name,
          legalName: business.legalName,
        },
      });
    }

    // Если организатора нет, возвращаем данные бизнеса для создания
    // Note: Business model doesn't have website/instagram fields
    return NextResponse.json({
      hasBusinessProfile: true,
      organizer: null,
      lastUsedOrganizer,
      business: {
        id: business.id,
        name: business.name,
        legalName: business.legalName,
        unp: business.unp,
        phone: business.phone,
      },
    });
  } catch (error) {
    console.error("[organizer-from-business] Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
