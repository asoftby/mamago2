type PayerProfile = { legalName?: string | null; unp?: string | null; payerType?: string | null } | null | undefined;

/** The one rule of "can an invoice be issued to this business": a name and a tax number. */
export function invoicePayer(profile: PayerProfile) {
  return profile?.legalName && profile.unp
    ? { name: profile.legalName, unp: profile.unp, organization: profile.payerType === "LEGAL_ENTITY" || profile.payerType === "SOLE_PROPRIETOR" }
    : null;
}
