import { recordBusinessContentActivity } from "@/server/services/business/businessContentAssistantActivity.service";
/**
 * POST /api/business/places/[id]/revision/submit
 * Submit revision for moderation
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { PlaceMediaSelectionError } from "@/server/services/placeMediaSelection";
import { canManagePlaceAsync } from "@/lib/auth/placeAccess";
import {
  checkUserBusinessPermission,
  isPlatformContentStaff,
} from "@/server/permissions/business-permissions";
import { submitPlaceRevisionForModeration, PlaceRevisionValidationError } from "@/server/services/placeRevision.service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: placeId } = await params;
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { revisionId, wizardSessionId } = body;

    if (!revisionId) {
      return NextResponse.json(
        { error: "revisionId is required" },
        { status: 400 }
      );
    }

    const revision = await prisma.placeRevision.findUnique({
      where: { id: revisionId },
      select: {
        placeId: true,
        place: {
          select: {
            createdByUserId: true,
            ownerBusinessId: true,
          },
        },
      },
    });

    if (!revision || revision.placeId !== placeId) {
      return NextResponse.json({ error: "Revision not found" }, { status: 404 });
    }

    if (!(await canManagePlaceAsync(user, revision.place))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!isPlatformContentStaff(user.role)) {
      const businessId = revision.place.ownerBusinessId;
      if (!businessId) {
        return NextResponse.json(
          {
            error: "Место не привязано к бизнес-профилю",
            code: "PLACE_NOT_LINKED_TO_BUSINESS",
          },
          { status: 422 },
        );
      }

      const canPublish = await checkUserBusinessPermission(
        user,
        businessId,
        "content.publish",
      );
      if (!canPublish) {
        return NextResponse.json(
          { error: "Forbidden", code: "BUSINESS_CONTENT_PUBLISH_FORBIDDEN" },
          { status: 403 },
        );
      }

      const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: { verificationStatus: true },
      });
      if (!business || business.verificationStatus !== "APPROVED") {
        return NextResponse.json(
          {
            error: "Business must be verified before submitting publications",
            code: "BUSINESS_NOT_APPROVED",
          },
          { status: 403 },
        );
      }
    }

    try {
      const submittedRevision = await submitPlaceRevisionForModeration(
        revisionId,
        user,
        wizardSessionId
      );
      await recordBusinessContentActivity(user, "place", placeId);
      return NextResponse.json({
        success: true,
        revision: submittedRevision,
      });
    } catch (serviceError) {
      const message = serviceError instanceof Error ? serviceError.message : "Failed to submit revision";

      if (message === "Place not found" || message === "Revision not found") {
        return NextResponse.json({ error: message }, { status: 404 });
      }
      if (message === "Unauthorized: not place owner") {
        return NextResponse.json({ error: message }, { status: 403 });
      }
      if (message.startsWith("Cannot submit revision from status:")) {
        return NextResponse.json({ error: message }, { status: 400 });
      }

      if (serviceError instanceof PlaceRevisionValidationError || serviceError instanceof PlaceMediaSelectionError) {
        return NextResponse.json({ error: serviceError.message }, { status: 400 });
      }
      // Do not return or log Prisma payloads containing business data.
      console.error("Place revision operation failed", serviceError instanceof Error ? serviceError.name : "UnknownError");
      return NextResponse.json({ error: "Не удалось сохранить изменения. Попробуйте ещё раз." }, { status: 500 });
    }
  } catch (error) {
    console.error("Submit revision error:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      { error: "Не удалось сохранить изменения. Попробуйте ещё раз." },
      { status: 500 }
    );
  }
}
