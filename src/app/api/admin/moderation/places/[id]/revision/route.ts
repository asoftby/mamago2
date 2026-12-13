/**
 * API endpoint for moderating Place revisions
 * POST /api/admin/moderation/places/[id]/revision
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import {
  approvePlaceRevision,
  requestPlaceRevisionChanges,
  rejectPlaceRevision,
  PlaceRevisionModerationError,
  PlaceRevisionValidationError,
} from "@/server/services/placeRevision.service";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();

    if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: placeId } = await params;
    const { revisionId, action, comment } = await req.json();

    if (typeof revisionId !== "string" || !revisionId) {
      return NextResponse.json(
        { error: "revisionId is required" },
        { status: 400 }
      );
    }

    if (!action || !["APPROVE", "NEEDS_REVISION", "REJECT"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    // Execute moderation action
    switch (action) {
      case "APPROVE":
        await approvePlaceRevision(revisionId, user.id, { placeId });
        break;

      case "NEEDS_REVISION":
        if (!comment) {
          return NextResponse.json(
            { error: "Comment is required for NEEDS_REVISION" },
            { status: 400 }
          );
        }
        await requestPlaceRevisionChanges(revisionId, user.id, comment, { placeId });
        break;

      case "REJECT":
        if (!comment) {
          return NextResponse.json(
            { error: "Comment is required for REJECT" },
            { status: 400 }
          );
        }
        await rejectPlaceRevision(revisionId, user.id, comment, { placeId });
        break;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof PlaceRevisionModerationError) {
      return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 409 });
    }
    if (error instanceof PlaceRevisionValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Place revision moderation error:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
      },
      { status: 500 }
    );
  }
}
