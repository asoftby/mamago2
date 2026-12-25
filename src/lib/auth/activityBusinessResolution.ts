/** Resolve the organizer's business independently of the venue owner. */
export function resolveActivityBusinessIdForCreate(input: {
  placeOwnerBusinessId: string | null | undefined;
  requestedBusinessId: string | null | undefined;
  userBusinessId: string | null | undefined;
}): string | null {
  return (
    input.requestedBusinessId ??
    input.userBusinessId ??
    null
  );
}

/** Existing publication ownership is stable when its venue changes. */
export function resolveActivityBusinessIdForPatch(input: {
  existingBusinessId: string | null;
  authorBusinessId: string | null;
  /** Present whenever PATCH submits a place, even if its ID is unchanged. */
  submittedPlace?: { ownerBusinessId: string | null };
}): string | null {
  return input.existingBusinessId ?? input.authorBusinessId ?? null;
}
