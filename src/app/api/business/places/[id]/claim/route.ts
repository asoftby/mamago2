/** POST /api/business/places/[id]/claim */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { isEmailVerified, jsonEmailNotVerified } from "@/lib/auth/requireVerifiedEmail";
import { getUserBusinessId } from "@/lib/auth/placeAccess";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { checkUserBusinessPermission } from "@/server/permissions/business-permissions";
import { notifyAdminsPlaceClaim } from "@/server/services/notification.service";
import { findApplicantBusiness, submitPlaceClaim } from "@/server/services/placeClaim.service";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: placeId } = await params;
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    if (!isEmailVerified(user)) return jsonEmailNotVerified();

    const memberBusinessId = await getUserBusinessId(user.id);
    const businessId = memberBusinessId ?? (await findApplicantBusiness(user.id))?.id;
    if (!businessId) {
      return NextResponse.json(
        { error: "Business required. You must have a business to claim a place." },
        { status: 403 },
      );
    }
    if (memberBusinessId && !(await checkUserBusinessPermission(user, businessId, "content.create"))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rate = await checkRateLimit(`place-claim:${user.id}`, 20, 60 * 60 * 1000);
    if (!rate.allowed) return NextResponse.json({ error: "Слишком много заявок подряд. Повторите позже." }, { status: 429 });

    const result = await submitPlaceClaim(placeId, businessId, user.id);
    if (!result.ok) {
      const [error, status] = {
        NOT_FOUND: ["Место не найдено", 404], ALREADY_YOURS: ["Это место уже под вашим управлением", 400], ALREADY_OWNED: ["У места уже есть владелец", 409],
      }[result.code] as [string, number];
      return NextResponse.json({ error, code: result.code }, { status });
    }
    if (result.created) {
      await notifyAdminsPlaceClaim({ claimId: result.id, title: result.title })
        .catch((error: unknown) => console.error("[place-claim] notification failed", error instanceof Error ? error.name : "unknown"));
    }
    return NextResponse.json({ ok: true, requestId: result.id, message: result.created ? "Claim request created" : "Request already exists" });
  } catch (error) {
    console.error("[API] Place claim error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
