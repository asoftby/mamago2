import type { Prisma } from "@prisma/client";
import { PartyApiError } from "./partyDraft.validation";

export type PartyBusinessActorRole = "OWNER" | "MANAGER";

/**
 * Owner decision (Nov 30): OWNER and MANAGER may confirm a party and mark the
 * prepayment, with an audit trail. Resolves the actor's role at execution time
 * (a revoked membership stops working at once) so it can be written into the
 * booking activity next to actorId.
 */
export async function requirePartyBusinessActor(
  tx: Prisma.TransactionClient,
  businessId: string,
  actorUserId: string,
): Promise<PartyBusinessActorRole> {
  const member = await tx.businessMember.findFirst({
    where: { businessId, userId: actorUserId, isActive: true, role: { in: ["OWNER", "MANAGER"] } },
    select: { role: true },
  });
  // Same answer as a missing request: a non-member learns nothing about it.
  if (!member) throw new PartyApiError(404, "Праздничная заявка не найдена");
  return member.role as PartyBusinessActorRole;
}
