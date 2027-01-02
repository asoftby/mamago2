/**
 * Canonical business authorization.
 *
 * BusinessMember is the source of truth for partner access. Platform roles are
 * only staff capabilities; BUSINESS_OWNER is not an authorization primitive.
 */

import type { Business, BusinessMember, User } from "@prisma/client";
import { BusinessMemberRole } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { readActiveBusinessId } from "@/server/business/activeBusinessCookie";

export type BusinessPermission =
  | "business.view"
  | "business.update"
  | "business.analytics.view"
  | "content.create"
  | "content.update"
  | "content.publish";

/** MVP: OWNER and MANAGER share the same permission set. */
export const rolePermissions: Record<BusinessMemberRole, BusinessPermission[]> = {
  OWNER: [
    "business.view",
    "business.update",
    "business.analytics.view",
    "content.create",
    "content.update",
    "content.publish",
  ],
  MANAGER: [
    "business.view",
    "business.update",
    "business.analytics.view",
    "content.create",
    "content.update",
    "content.publish",
  ],
};

export class BusinessAccessHttpError extends Error {
  constructor(
    public readonly status: 401 | 403 | 404,
    message: string,
  ) {
    super(message);
    this.name = "BusinessAccessHttpError";
  }
}

export function isBusinessAccessHttpError(e: unknown): e is BusinessAccessHttpError {
  return e instanceof BusinessAccessHttpError;
}

export function nextResponseFromBusinessAccessError(error: unknown): NextResponse | null {
  if (isBusinessAccessHttpError(error)) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return null;
}

export function isPlatformContentStaff(role: string | undefined): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

export function hasBusinessPermission(
  role: BusinessMemberRole,
  permission: BusinessPermission,
): boolean {
  return rolePermissions[role].includes(permission);
}

/** Active membership row, or null if none. */
export async function getBusinessMembership(
  userId: string,
  businessId: string,
): Promise<BusinessMember | null> {
  return prisma.businessMember.findFirst({
    where: {
      userId,
      businessId,
      isActive: true,
      role: { in: [BusinessMemberRole.OWNER, BusinessMemberRole.MANAGER] },
    },
  });
}

/** Only an active OWNER may request changes to approved registration identity. */
export async function canChangeApprovedBusinessRegistration(
  userId: string,
  businessId: string,
): Promise<boolean> {
  const member = await getBusinessMembership(userId, businessId);
  return member?.role === BusinessMemberRole.OWNER;
}

/** Owned business metadata only. Do not use this as an authorization check. */
export async function getOwnedBusinessForUser(userId: string): Promise<Business | null> {
  return prisma.business.findUnique({ where: { ownerUserId: userId } });
}

/**
 * Partner cabinet business resolved only through canonical active membership.
 * With several companies: the one the user opened last (cookie), else the oldest
 * membership. A disabled company never hides a working one.
 */
export async function getPartnerCabinetBusiness(userId: string): Promise<Business | null> {
  const members = await prisma.businessMember.findMany({
    where: {
      userId,
      isActive: true,
      role: { in: [BusinessMemberRole.OWNER, BusinessMemberRole.MANAGER] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { business: true },
  });
  if (members.length < 2) return members[0]?.business ?? null;

  const businesses = members.map((member) => member.business);
  const working = businesses.filter((business) => business.operationalStatus === "ACTIVE");
  const candidates = working.length > 0 ? working : businesses;
  const selectedId = await readActiveBusinessId();
  return candidates.find((business) => business.id === selectedId) ?? candidates[0];
}

/** Companies the user can open in the cabinet, in the same order as the default choice. */
export async function listCabinetBusinesses(userId: string): Promise<Array<{ id: string; name: string }>> {
  const members = await prisma.businessMember.findMany({
    where: {
      userId,
      isActive: true,
      role: { in: [BusinessMemberRole.OWNER, BusinessMemberRole.MANAGER] },
      business: { operationalStatus: "ACTIVE" },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { business: { select: { id: true, name: true } } },
  });
  return members.map((member) => member.business);
}

async function getEffectiveMemberRole(
  userId: string,
  businessId: string,
): Promise<BusinessMemberRole | null> {
  const member = await getBusinessMembership(userId, businessId);
  return member?.role ?? null;
}

/** Canonical resource access: active membership only (ADMIN ops bypass). */
export async function canAccessBusiness(
  userId: string,
  businessId: string,
): Promise<boolean> {
  return (await getBusinessMembership(userId, businessId)) !== null;
}

export async function canAccessBusinessResource(
  user: Pick<User, "id" | "role"> | null,
  businessId: string,
): Promise<boolean> {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (user.role === "MODERATOR") return false;
  return canAccessBusiness(user.id, businessId);
}

export async function requireBusinessAccess(
  user: Pick<User, "id" | "role"> | null,
  businessId: string,
): Promise<void> {
  if (!user) {
    throw new BusinessAccessHttpError(401, "Authentication required");
  }

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true },
  });
  if (!business) {
    throw new BusinessAccessHttpError(404, "Business not found");
  }

  if (user.role === "ADMIN") return;
  if (user.role === "MODERATOR") {
    throw new BusinessAccessHttpError(403, "Forbidden");
  }

  if (!(await canAccessBusiness(user.id, businessId))) {
    throw new BusinessAccessHttpError(403, "Forbidden");
  }
}

export async function requireBusinessPermission(
  user: Pick<User, "id" | "role"> | null,
  businessId: string,
  permission: BusinessPermission,
): Promise<void> {
  if (!user) {
    throw new BusinessAccessHttpError(401, "Authentication required");
  }

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, operationalStatus: true },
  });
  if (!business) {
    throw new BusinessAccessHttpError(404, "Business not found");
  }

  if (user.role === "ADMIN") return;
  if (user.role === "MODERATOR") {
    throw new BusinessAccessHttpError(403, "Forbidden");
  }

  // Suspended/archived businesses may be inspected but cannot mutate content.
  if (permission.startsWith("content.") && business.operationalStatus !== "ACTIVE") {
    throw new BusinessAccessHttpError(403, "Business is not active");
  }

  const effectiveRole = await getEffectiveMemberRole(user.id, businessId);
  if (!effectiveRole || !hasBusinessPermission(effectiveRole, permission)) {
    throw new BusinessAccessHttpError(403, "Forbidden");
  }
}

export async function checkUserBusinessPermission(
  user: Pick<User, "id" | "role"> | null,
  businessId: string,
  permission: BusinessPermission,
): Promise<boolean> {
  try {
    await requireBusinessPermission(user, businessId, permission);
    return true;
  } catch (e) {
    if (isBusinessAccessHttpError(e)) return false;
    throw e;
  }
}

/**
 * Canonical gate for non-resource-specific B2B tools (media picker, AI helpers,
 * temp uploads, etc.). Staff may use editorial tools; partners need an active
 * BusinessMember with the requested permission on their cabinet business.
 */
export async function checkBusinessToolPermission(
  user: Pick<User, "id" | "role"> | null,
  permission: BusinessPermission = "content.create",
): Promise<boolean> {
  if (!user) return false;
  if (isPlatformContentStaff(user.role)) return true;

  const business = await getPartnerCabinetBusiness(user.id);
  if (!business) return false;
  return checkUserBusinessPermission(user, business.id, permission);
}
