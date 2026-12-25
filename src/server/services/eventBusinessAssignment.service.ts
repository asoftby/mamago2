import prisma from "@/lib/prisma";
import { logAdminAudit } from "./adminAuditLog.service";

export type EventBusinessAssignmentResult =
  | { ok: true; changed: boolean }
  | { ok: false; code: "FORBIDDEN" | "BUSINESS_NOT_ELIGIBLE" | "EVENT_NOT_FOUND" | "ASSIGNMENT_CONFLICT" };

/** Assign or reassign an Event to an eligible Business without rewriting bookings. */
export async function assignEventBusiness(input: {
  eventId: string;
  businessId: string;
  expectedBusinessId: string | null;
  reason: string;
  actorId: string;
}): Promise<EventBusinessAssignmentResult> {
  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: input.actorId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
    if (!actor) return { ok: false, code: "FORBIDDEN" } as const;

    const businesses = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Business"
      WHERE id = ${input.businessId} AND "operationalStatus" = 'ACTIVE' AND "verificationStatus" = 'APPROVED'
      FOR SHARE
    `;
    if (!businesses.length) return { ok: false, code: "BUSINESS_NOT_ELIGIBLE" } as const;

    await tx.$queryRaw`
      SELECT id FROM "Activity"
      WHERE id = ${input.eventId} AND type = 'EVENT'
      FOR UPDATE
    `;
    const event = await tx.activity.findFirst({
      where: { id: input.eventId, type: "EVENT", status: { not: "DELETED" } },
      select: { businessId: true },
    });
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as const;
    if (event.businessId !== input.expectedBusinessId) return { ok: false, code: "ASSIGNMENT_CONFLICT" } as const;
    if (event.businessId === input.businessId) return { ok: true, changed: false } as const;

    const updated = await tx.activity.updateMany({
      where: { id: input.eventId, type: "EVENT", businessId: input.expectedBusinessId },
      data: { businessId: input.businessId },
    });
    if (updated.count !== 1) return { ok: false, code: "ASSIGNMENT_CONFLICT" } as const;

    await logAdminAudit({
      actorId: actor.id,
      actorRole: "ADMIN",
      action: "EVENT_BUSINESS_ASSIGNED",
      entityType: "ACTIVITY",
      entityId: input.eventId,
      reason: input.reason,
      before: { businessId: input.expectedBusinessId },
      after: { businessId: input.businessId },
    }, tx);
    return { ok: true, changed: true } as const;
  });
}
