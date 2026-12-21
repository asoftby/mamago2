import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prismaBase, searchIndexer } from "@/lib/prisma";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { revalidateEventMutationPaths } from "@/lib/business/eventMutationSideEffects";
import { getCurrentUser } from "@/lib/auth/server";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";

const schema = z.object({
  businessId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(5).max(1000),
  expectedBusinessId: z.string().nullable(),
});

/** Explicit administrator-only assignment; never rewrites existing bookings. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const rejected = requireSameOriginJsonMutation(request);
  if (rejected) return rejected;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_ASSIGNMENT" }, { status: 400 });
  const { id } = await params;
  const { businessId, reason, expectedBusinessId } = parsed.data;

  const result = await prismaBase.$transaction(async (tx) => {
    const target = await tx.business.findFirst({
      where: { id: businessId, operationalStatus: "ACTIVE", verificationStatus: "APPROVED" },
      select: { id: true },
    });
    if (!target) return { code: "BUSINESS_NOT_ELIGIBLE" } as const;
    const event = await tx.activity.findFirst({
      where: { id, type: "EVENT", status: { not: "DELETED" } },
      select: { businessId: true },
    });
    if (!event) return { code: "EVENT_NOT_FOUND" } as const;
    if (event.businessId !== expectedBusinessId) return { code: "ASSIGNMENT_CONFLICT" } as const;
    if (event.businessId === businessId) return { code: "UNCHANGED" } as const;
    const updated = await tx.activity.updateMany({
      where: { id, type: "EVENT", businessId: expectedBusinessId, status: { not: "DELETED" } },
      data: { businessId },
    });
    if (updated.count !== 1) return { code: "ASSIGNMENT_CONFLICT" } as const;
    await logAdminAudit({
      actorId: user.id, actorRole: "ADMIN", action: "EVENT_BUSINESS_ASSIGNED",
      entityType: "ACTIVITY", entityId: id, reason,
      before: { businessId: expectedBusinessId },
      after: { businessId },
    }, tx);
    return { code: "ASSIGNED" } as const;
  });
  const statuses = { BUSINESS_NOT_ELIGIBLE: 409, EVENT_NOT_FOUND: 404, ASSIGNMENT_CONFLICT: 409 } as const;
  if (result.code in statuses) return NextResponse.json({ error: result.code }, { status: statuses[result.code as keyof typeof statuses] });
  if (result.code === "ASSIGNED") {
    await searchIndexer.upsertActivity(id);
    await revalidateEventMutationPaths(id, "moderation-status-change");
  }
  return NextResponse.json({ success: true, changed: result.code === "ASSIGNED" });
}
