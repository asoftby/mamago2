import prisma from "@/lib/prisma";
import { getBusinessMembership } from "@/server/permissions/business-permissions";
import { billingPayerInputSchema, billingPayerDetailsSchema } from "@/lib/validation/billingPayerProfile";
import { businessPayerIdentity } from "@/lib/business/registrationIdentity";
import { z } from "zod";
const modeSchema = z.object({ identityMode: z.enum(["BUSINESS", "OTHER"]) });
const businessDetailsSchema = billingPayerDetailsSchema.extend({ legalAddress: z.string().trim().max(500).optional() });
async function requireActiveOwner(userId: string, businessId: string) {
  const membership = await getBusinessMembership(userId, businessId);
  if (membership?.role !== "OWNER") throw new Error("OWNER_REQUIRED");
}
export async function getBusinessPayer(ownerUserId: string) {
  const business = await prisma.business.findUnique({ where: { ownerUserId }, select: { id: true, subjectType: true, legalName: true, registrationFullName: true, unp: true, billingPayerProfile: true } });
  if (!business) throw new Error("OWNER_REQUIRED");
  await requireActiveOwner(ownerUserId, business.id);
  const stored = business.billingPayerProfile;
  const identityMode = stored?.identityMode ?? "BUSINESS";
  return { profile: identityMode === "BUSINESS" ? { ...stored, ...businessPayerIdentity(business), identityMode } : stored, identityMode, businessIdentity: businessPayerIdentity(business) };
}
export async function saveBusinessPayer(ownerUserId: string, payload: unknown) {
  const mode = modeSchema.parse(payload);
  const parsed = mode.identityMode === "BUSINESS" ? businessDetailsSchema.parse(payload) : billingPayerInputSchema.parse(payload);
  const business = await prisma.business.findUnique({ where: { ownerUserId }, select: { id: true } });
  if (!business) throw new Error("OWNER_REQUIRED");
  await requireActiveOwner(ownerUserId, business.id);
  // No writable duplicate of canonical registration identity in BUSINESS mode.
  const identity = mode.identityMode === "BUSINESS" ? { payerType: "BUSINESS", legalName: "" } : {};
  // This PUT omits cleared optional identity fields. Prisma skips undefined
  // on update, which would retain the previous payer's address or UNP.
  const data = {
    ...parsed, ...identity, identityMode: mode.identityMode,
    legalAddress: parsed.legalAddress || null,
    unp: "unp" in parsed && typeof parsed.unp === "string" ? parsed.unp : null,
  };
  return prisma.billingPayerProfile.upsert({ where: { businessId: business.id }, create: { businessId: business.id, payerType: "BUSINESS", legalName: "", ...data }, update: data });
}
