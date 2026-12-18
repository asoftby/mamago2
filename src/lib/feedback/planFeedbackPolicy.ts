/**
 * Private emoji reactions never require a verified phone.
 * Text comments require SMS verification, independently of the v1 rollout.
 */
export function requiresVerifiedPhoneForPlanFeedback(input: {
  feedbackV1Enabled: boolean;
  comment?: string | null;
}): boolean {
  return Boolean(input.comment?.trim());
}

/** Legacy: only the author may attach one missing comment to the original emoji. */
export function canCompleteLegacyPlanComment(input: {
  requesterId: string;
  ownerId: string;
  savedSentiment: string | null;
  newSentiment: string;
  savedComment: string | null;
  newComment: string | null;
}): boolean {
  return input.requesterId === input.ownerId &&
    input.savedSentiment !== null &&
    input.savedSentiment === input.newSentiment &&
    !input.savedComment &&
    Boolean(input.newComment?.trim());
}
