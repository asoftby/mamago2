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
