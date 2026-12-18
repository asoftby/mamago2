/**
 * POST /api/admin/moderation/events/[id]  — moderate activity (approve / needs_revision / reject)
 * DELETE /api/admin/moderation/events/[id] — hard-delete an isolated draft event
 *
 * Notifications are sent inside the service layer.
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { deleteActivity } from "@/server/services/activity.service";
import { DuplicateEventOccurrenceError } from "@/server/services/business/businessEventDuplicates";
import { fetchActivityEventRowSummary } from "@/lib/activity/fetchActivityEventRowSummary";
import { revalidateEventMutationPaths, resolveEventRevalidationTargets } from "@/lib/business/eventMutationSideEffects";
import { syncEventHomeStories } from "@/server/stories/homeStoryItems";
import { revalidatePath } from "next/cache";
import {
  isContentLifecycleOperationError,
  lifecycleErrorResponsePayload,
} from "@/server/services/contentLifecycleOperation.service";
import {
  approveActivity,
  needsRevisionActivity,
  rejectActivity,
} from "@/server/services/moderation.service";
import { createPublishTimer } from "@/server/utils/publishPipeline";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const timer = createPublishTimer("publish:event");
  try {
    const { id } = await params;
    const user = await getCurrentUser();

    if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { action, comment } = await req.json();

    if (!action || !["APPROVE", "NEEDS_REVISION", "REJECT"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid action. Must be APPROVE, NEEDS_REVISION, or REJECT" },
        { status: 400 },
      );
    }

    if ((action === "NEEDS_REVISION" || action === "REJECT") && !comment?.trim()) {
      return NextResponse.json(
        { error: "Comment is required for NEEDS_REVISION and REJECT actions" },
        { status: 400 },
      );
    }

    try {
      switch (action) {
        case "APPROVE":        await approveActivity(id, user.id, comment); break;
        case "NEEDS_REVISION": await needsRevisionActivity(id, user.id, comment); break;
        case "REJECT":         await rejectActivity(id, user.id, comment); break;
      }
      timer.mark("status");
    } catch (serviceError) {
      if (serviceError instanceof DuplicateEventOccurrenceError) return NextResponse.json({ error: serviceError.message, code: "DUPLICATE_EVENT_OCCURRENCE", existingEventId: serviceError.eventId }, { status: 409 });
      return NextResponse.json(
        { error: serviceError instanceof Error ? serviceError.message : "Moderation failed" },
        { status: 400 },
      );
    }

    const revalidateScope =
      action === "APPROVE" ? "moderation-status-change" : "visibility-change";
    await revalidateEventMutationPaths(id, revalidateScope);
    timer.mark("response");
    timer.log({ action });
    return NextResponse.json({ success: true, action });
  } catch (error) {
    timer.log({ error: 1 });
    console.error("Activity moderation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await params;
    const summary = await fetchActivityEventRowSummary(id);
    if (!summary || summary.status === "DELETED") {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    if (summary.status === "ARCHIVED" && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Удаление из архива доступно только администратору" },
        { status: 403 },
      );
    }

    const previousTargets = await resolveEventRevalidationTargets(id);
    await deleteActivity(id, user);
    try {
      await syncEventHomeStories(id);
      await revalidateEventMutationPaths(id, "visibility-change", previousTargets);
      revalidatePath("/business/analytics");
      revalidatePath("/business/dashboard");
    } catch (error) {
      console.error("Event deleted; cache invalidation failed", error);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (isContentLifecycleOperationError(error)) {
      return NextResponse.json(
        lifecycleErrorResponsePayload(error),
        { status: error.statusCode },
      );
    }
    console.error("[admin] Delete moderation event error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
