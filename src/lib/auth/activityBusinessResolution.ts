/**
 * Resolve the business scope for a newly-created activity.
 *
 * A business-owned Place is authoritative. For legacy/unowned Places we keep
 * an explicitly requested business, otherwise fall back to the user's active
 * partner business. This prevents EXISTING_PLACE selections with
 * ownerBusinessId=null from losing the author's business scope.
 */
export function resolveActivityBusinessIdForCreate(input: {
  placeOwnerBusinessId: string | null | undefined;
  requestedBusinessId: string | null | undefined;
  userBusinessId: string | null | undefined;
}): string | null {
  return (
    input.placeOwnerBusinessId ??
    input.requestedBusinessId ??
    input.userBusinessId ??
    null
  );
}

/**
 * A supplied Place follows the PATCH ownership rule, even when unchanged.
 * Without a supplied Place, existing events retain their booking business;
 * a legacy event may fall back to its author's own Business.
 *
 * The editor may be a moderator or an employee, not the author. Never adopt
 * the editor's business, and never infer the recipient from the Organizer.
 */
export function resolveActivityBusinessIdForPatch(input: {
  existingBusinessId: string | null;
  authorBusinessId: string | null;
  /** Present whenever PATCH submits a place, even if its ID is unchanged. */
  submittedPlace?: { ownerBusinessId: string | null };
}): string | null {
  if (input.submittedPlace) {
    return input.submittedPlace.ownerBusinessId ?? input.existingBusinessId ?? null;
  }
  return input.existingBusinessId ?? input.authorBusinessId;
}
