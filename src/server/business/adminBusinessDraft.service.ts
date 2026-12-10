import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { BusinessCreateSchema } from "./business.schema";

const draftSchema = BusinessCreateSchema.extend({
  name: BusinessCreateSchema.shape.name.trim().min(2),
  ownerEmail: z.string().trim().email().max(254).toLowerCase(),
  unp: z.string().trim().regex(/^\d{9}$/),
});

export async function createAdminBusinessDraft(actorId: string, input: unknown) {
  const validated = draftSchema.safeParse(input);
  if (!validated.success) return { ok: false, code: "INVALID_INPUT" } as const;

  const { ownerEmail, name, unp } = validated.data;
  try {
    return await prisma.$transaction(async (tx) => {
      const admin = await tx.user.findFirst({
        where: { id: actorId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
        select: { id: true },
      });
      if (!admin) return { ok: false, code: "FORBIDDEN" } as const;

      const owner = await tx.user.findUnique({
        where: { email: ownerEmail, status: "ACTIVE", deletedAt: null },
        select: { id: true },
      });
      if (!owner) return { ok: false, code: "OWNER_NOT_FOUND" } as const;

      // Standard business verification activates the OWNER membership.
      const business = await tx.business.create({
        data: {
          name, unp, ownerUserId: owner.id,
          members: { create: { userId: owner.id, role: "OWNER", isActive: false } },
        },
        select: { id: true },
      });
      await logAdminAudit({
        actorId: admin.id,
        actorRole: "ADMIN",
        action: "BUSINESS_DRAFT_CREATED",
        entityType: "BUSINESS",
        entityId: business.id,
        after: { ownerUserId: owner.id, verificationStatus: "DRAFT" },
      }, tx);
      return { ok: true, businessId: business.id } as const;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, code: "ALREADY_EXISTS" } as const;
    }
    throw error;
  }
}
