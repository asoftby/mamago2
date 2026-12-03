export type PartyContactPrefill = { name: string | null; phone: string | null };

/**
 * Contact the parent used last time wins over the account profile: it is what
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
