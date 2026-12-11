/** POST /api/business/activities-v2/[id]/submit */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import prisma, { prismaBase, searchIndexer } from "@/lib/prisma";
import { ContentStatus } from "@prisma/client";
import { assertNoDuplicateEventOccurrence, DuplicateEventOccurrenceError, DuplicateEventScopeError } from "@/server/services/business/businessEventDuplicates";
import {
  assertEventBookingQuotaAfterMutation,
  captureEventBookingQuotaState,
  EventBookingQuotaError,
} from "@/server/services/booking/eventBookingQuota.service";
import { isPlaceRequired } from "@/lib/activity/classification";
import {
  canManageActivityById,
  resolveCanonicalActivityBusinessId,
} from "@/lib/auth/activityAccess";
import {
  checkUserBusinessPermission,
  isPlatformContentStaff,
} from "@/server/permissions/business-permissions";

interface ValidationError {
  error: "VALIDATION";
  missing: string[];
  fields: Record<string, string>;
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { id } = await params;
    const activity = await prisma.activity.findUnique({
      where: { id },
      include: {
        images: true,
        place: { select: { ownerBusinessId: true } },
      },
    });
    if (!activity) return NextResponse.json({ error: "Activity not found" }, { status: 404 });
    if (!(await canManageActivityById(user, id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!isPlatformContentStaff(user.role)) {
      const businessId = resolveCanonicalActivityBusinessId(activity, activity.place);
      if (!businessId) {
        return NextResponse.json({ error: "Business access required" }, { status: 403 });
      }
      if (!(await checkUserBusinessPermission(user, businessId, "content.publish"))) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: { verificationStatus: true, operationalStatus: true },
      });
      if (
        !business ||
        business.verificationStatus !== "APPROVED" ||
        business.operationalStatus !== "ACTIVE"
      ) {
        return NextResponse.json(
          { error: "Business must be verified and active before submitting publications" },
          { status: 403 },
        );
      }
    }

    if (
      activity.status !== ContentStatus.DRAFT &&
      activity.status !== ContentStatus.REJECTED &&
      activity.status !== ContentStatus.NEEDS_REVISION
    ) {
      return NextResponse.json(
        { error: `Cannot submit from status: ${activity.status}` },
        { status: 400 },
      );
    }

    const missing: string[] = [];
    const fields: Record<string, string> = {};
    if (!activity.title?.trim()) {
      missing.push("title");
      fields.title = "Title is required";
    }
    if (!activity.shortDesc?.trim()) {
      missing.push("shortDesc");
      fields.shortDesc = "Short description is required";
    }
    if (!activity.type) {
      missing.push("type");
      fields.type = "Activity type is required";
    }
    if (!activity.scheduleMode) {
      missing.push("scheduleMode");
      fields.scheduleMode = "Schedule mode is required";
    }
    if (activity.type && isPlaceRequired(activity.type) && !activity.placeId) {
      missing.push("placeId");
      fields.placeId = "Place is required for this activity type";
    }
    if (!activity.coverImageId) {
      missing.push("coverImageId");
      fields.coverImageId = "Cover image is required";
    }

    if (missing.length > 0) {
      const response: ValidationError = { error: "VALIDATION", missing, fields };
      return NextResponse.json(response, { status: 400 });
    }

    await prismaBase.$transaction(async (tx) => {
      const quotaBefore = await captureEventBookingQuotaState(tx, id);
      if (!quotaBefore) await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
      const current = await tx.activity.findUnique({where:{id},select:{status:true,type:true,businessId:true,placeId:true,place:{select:{ownerBusinessId:true}}}});
      if (!current || current.status !== activity.status) throw new DuplicateEventScopeError();
      const scope = current.type === "EVENT" ? resolveCanonicalActivityBusinessId(current,current.place) : null;
      if (scope) {
        if (!isPlatformContentStaff(user.role) && !(await tx.businessMember.findFirst({where:{businessId:scope,userId:user.id,isActive:true,role:{in:["OWNER","MANAGER"]},business:{operationalStatus:"ACTIVE"}},select:{id:true}}))) throw new DuplicateEventScopeError();
        await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${scope} FOR NO KEY UPDATE`;
      }
      await tx.activity.update({
        where: { id },
        data: { status: ContentStatus.PENDING },
      });
      if (scope) await assertNoDuplicateEventOccurrence(tx,{id,businessId:scope});
      await assertEventBookingQuotaAfterMutation(tx, id, quotaBefore);
      await tx.moderationLog.create({
        data: {
          entityType: "ACTIVITY",
          entityId: id,
          action: "SUBMIT",
          message: "Submitted for moderation",
          reviewedByUserId: null,
        },
      });
    });

    await searchIndexer.upsertActivity(id);
    const updatedActivity = await prisma.activity.findUnique({
      where: { id },
      include: {
        place: { select: { id: true, title: true } },
        images: { orderBy: { sortOrder: "asc" } },
      },
    });

    return NextResponse.json({ success: true, activity: updatedActivity });
  } catch (error) {
    if (error instanceof DuplicateEventScopeError) return NextResponse.json({error:"Публикация изменилась или недоступна"},{status:409});
    if (error instanceof DuplicateEventOccurrenceError) return NextResponse.json({error:error.message,code:"DUPLICATE_EVENT_OCCURRENCE",existingEventId:error.eventId},{status:409});
    if (error instanceof EventBookingQuotaError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
    }
    console.error("Submit activity error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
