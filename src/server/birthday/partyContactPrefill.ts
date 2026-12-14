export type PartyContactPrefill = { name: string | null; phone: string | null };

/**
 * Contact from the last submitted request wins over the account profile: it is what
 * they told performers before. Only a verified account phone is offered.
 */
export function partyContactPrefill(
  user: { displayName: string | null; phoneE164: string | null; phoneVerifiedAt: Date | null },
  lastParty: { contactName: string | null; contactPhone: string | null } | null,
): PartyContactPrefill {
  const name = lastParty?.contactName?.trim() || user.displayName?.trim() || null;
  const phone = lastParty?.contactPhone?.trim() || (user.phoneVerifiedAt ? user.phoneE164 : null) || null;
  return { name, phone };
}

/** Only a submitted request: contacts typed into an abandoned draft were never sent to anyone. */
export function lastSubmittedContactQuery(ownerUserId: string) {
  return {
    where: { ownerUserId, contactPhone: { not: null }, submittedAt: { not: null } },
    orderBy: [{ submittedAt: "desc" as const }, { id: "desc" as const }],
    select: { contactName: true, contactPhone: true },
  };
}
