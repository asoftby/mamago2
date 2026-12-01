import assert from "node:assert/strict";
import { canCompleteLegacyPlanComment, requiresVerifiedPhoneForPlanFeedback } from "./planFeedbackPolicy";

assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: false, comment: null }), false);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: true, comment: null }), false);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: true, comment: "" }), false);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: true, comment: "   " }), false);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: true, comment: "Классно" }), true);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: false, comment: "Классно" }), true);
assert.equal(requiresVerifiedPhoneForPlanFeedback({ feedbackV1Enabled: false, comment: "   " }), false);
const base = { requesterId: "u1", ownerId: "u1", savedSentiment: "LIKE", newSentiment: "LIKE", savedComment: null, newComment: "Очень понравилось" };
assert.equal(canCompleteLegacyPlanComment(base), true);
assert.equal(canCompleteLegacyPlanComment({ ...base, requesterId: "u2" }), false);
assert.equal(canCompleteLegacyPlanComment({ ...base, newSentiment: "DISLIKE" }), false);
assert.equal(canCompleteLegacyPlanComment({ ...base, savedComment: "Уже оставлен" }), false);
assert.equal(canCompleteLegacyPlanComment({ ...base, newComment: "   " }), false);
assert.equal(canCompleteLegacyPlanComment({ ...base, savedSentiment: null }), false);
console.log("✅ plan feedback verification and comment completion policy");
