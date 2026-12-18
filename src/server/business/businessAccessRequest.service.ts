import "server-only";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { normalizePhoneToE164 } from "@/lib/phone/phoneNormalize";
import { getBusinessMembership } from "@/server/permissions/business-permissions";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { notifySupportBusinessAccessRequest } from "@/server/support/supportTelegram";
import {
  BusinessAccessRequesterRole,
  BusinessMemberRole,
  type BusinessAccessRequest,
} from "@prisma/client";

export const businessAccessRequestSchema = z
  .object({
    unp: z.string().regex(/^[0-9]{9}$/, "УНП должен содержать 9 цифр"),
    name: z.string().trim().min(2, "Укажите имя").max(200),
    phone: z.string().trim().max(40).optional(),
    email: z.string().trim().email("Некорректный email").max(200).optional(),
    requesterRole: z.nativeEnum(BusinessAccessRequesterRole),
    comment: z.string().trim().max(2000).optional(),
  })
  .refine((data) => Boolean(data.phone) || Boolean(data.email), {
    message: "Укажите телефон или email для связи",
    path: ["phone"],
  });

export type BusinessAccessRequestInput = z.infer<typeof businessAccessRequestSchema>;

export type CreateBusinessAccessRequestResult =
  | { ok: true; request: BusinessAccessRequest }
  | { ok: true; alreadyPending: true; request: BusinessAccessRequest }
  | {
      ok: false;
      code:
        | "BUSINESS_NOT_FOUND_BY_UNP"
        | "BUSINESS_ALREADY_OWNED_BY_USER"
        | "BUSINESS_ALREADY_ACCESSIBLE";
      message: string;
    };

/**
 * Creates a BusinessAccessRequest for `requesterUserId` against the Business matching `unp`.
 * Never creates a duplicate PENDING request for the same (business, requester) pair.
 */
export async function createBusinessAccessRequest(
  requesterUserId: string,
  input: BusinessAccessRequestInput,
): Promise<CreateBusinessAccessRequestResult> {
  const business = await prisma.business.findUnique({
    where: { unp: input.unp },
    select: { id: true, ownerUserId: true },
  });

  if (!business) {
    return {
      ok: false,
      code: "BUSINESS_NOT_FOUND_BY_UNP",
      message: "Бизнес с таким УНП не найден.",
    };
  }

  if (business.ownerUserId === requesterUserId) {
    return {
      ok: false,
      code: "BUSINESS_ALREADY_OWNED_BY_USER",
      message: "Этот бизнес уже связан с вашим аккаунтом.",
    };
  }

  const existingMembership = await getBusinessMembership(requesterUserId, business.id);
  if (existingMembership) {
    return {
      ok: false,
      code: "BUSINESS_ALREADY_ACCESSIBLE",
      message: "У вас уже есть доступ к этому бизнесу.",
    };
  }

  const existingPending = await prisma.businessAccessRequest.findFirst({
    where: { businessId: business.id, requesterUserId, status: "PENDING" },
  });
  if (existingPending) {
    return { ok: true, alreadyPending: true, request: existingPending };
  }

  const phone = input.phone ? normalizePhoneToE164(input.phone) : undefined;

  const request = await prisma.businessAccessRequest.create({
    data: {
      businessId: business.id,
      requesterUserId,
      unp: input.unp,
      name: input.name,
      phone,
      email: input.email,
      requesterRole: input.requesterRole,
      comment: input.comment,
    },
  });

  notifySupportBusinessAccessRequest({
    requestId: request.id,
    businessId: business.id,
    unp: input.unp,
    requesterName: input.name,
    requesterUserId,
    phone,
    email: input.email,
    requesterRole: input.requesterRole,
    comment: input.comment,
  }).catch((e) => console.error("[businessAccessRequest] telegram notify failed:", e));

  return { ok: true, request };
}

export class BusinessAccessRequestReviewError extends Error {
  constructor(
    message: string,
    public code: "REQUEST_NOT_FOUND" | "REQUEST_NOT_PENDING" | "FORBIDDEN" | "MEMBERSHIP_REVOKED",
  ) {
    super(message);
    this.name = "BusinessAccessRequestReviewError";
  }
}

async function reviewBusinessAccessRequest(
  requestId: string,
  adminUserId: string,
  status: "APPROVED" | "REJECTED",
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: adminUserId, role: "ADMIN", status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
    if (!actor) throw new BusinessAccessRequestReviewError("Administrator required", "FORBIDDEN");

    const [request] = await tx.businessAccessRequest.updateManyAndReturn({
      where: { id: requestId, status: "PENDING" },
      data: { status, reviewedAt: new Date(), reviewedByAdminId: actor.id },
      select: { businessId: true, requesterUserId: true },
    });
    if (!request) {
      const existing = await tx.businessAccessRequest.findUnique({
        where: { id: requestId },
        select: { id: true },
      });
      if (!existing) throw new BusinessAccessRequestReviewError("Request not found", "REQUEST_NOT_FOUND");
      throw new BusinessAccessRequestReviewError("Request is no longer pending", "REQUEST_NOT_PENDING");
    }

    let grantedRole: BusinessMemberRole | null = null;
    if (status === "APPROVED") {
      const memberKey = { businessId: request.businessId, userId: request.requesterUserId };
      const created = await tx.businessMember.createMany({
        data: { ...memberKey, role: BusinessMemberRole.MANAGER, isActive: true },
        skipDuplicates: true,
      });
      if (created.count) {
        grantedRole = BusinessMemberRole.MANAGER;
      } else {
        const existing = await tx.businessMember.findUnique({
          where: { businessId_userId: memberKey },
          select: { isActive: true },
        });
        if (!existing?.isActive) {
          throw new BusinessAccessRequestReviewError("Membership was revoked", "MEMBERSHIP_REVOKED");
        }
      }
    }

    await logAdminAudit({
      actorId: actor.id,
      actorRole: "ADMIN",
      action: status === "APPROVED" ? "BUSINESS_ACCESS_REQUEST_APPROVED" : "BUSINESS_ACCESS_REQUEST_REJECTED",
      entityType: "BUSINESS_ACCESS_REQUEST",
      entityId: requestId,
      before: { status: "PENDING" },
      after: { status, grantedRole },
      metadata: { businessId: request.businessId, requesterUserId: request.requesterUserId },
    }, tx);
  });
}

export async function approveBusinessAccessRequest(requestId: string, adminUserId: string): Promise<void> {
  await reviewBusinessAccessRequest(requestId, adminUserId, "APPROVED");
}

export async function rejectBusinessAccessRequest(requestId: string, adminUserId: string): Promise<void> {
  await reviewBusinessAccessRequest(requestId, adminUserId, "REJECTED");
}
