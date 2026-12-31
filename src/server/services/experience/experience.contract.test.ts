import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const service = readFileSync(new URL("./experience.service.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../../../../prisma/schema.prisma", import.meta.url), "utf8");
const analyticsService = readFileSync(
  new URL("../analytics/AnalyticsEventService.ts", import.meta.url),
  "utf8",
);
const genericAnalyticsRoute = readFileSync(
  new URL("../../../app/api/analytics/events/route.ts", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../../../../prisma/migrations/20261001134500_add_plan_experience_feedback_loop/migration.sql", import.meta.url),
  "utf8",
);
const reminder = readFileSync(
  new URL("../../notifications/jobs/run-plan-event-reminders-core.ts", import.meta.url),
  "utf8",
);
const digest = readFileSync(
  new URL("../../notifications/jobs/run-plan-tomorrow-digests-core.ts", import.meta.url),
  "utf8",
);
const ui = readFileSync(
  new URL("../../../app/(public)/me/plan/ExperienceCheckIn.tsx", import.meta.url),
  "utf8",
);
// Overlay card should submit the rating on face selection, allow dismissing a
// pending prompt, and keep the visit history available after all prompts close.
const planFeedbackCard = readFileSync(
  new URL("../../../features/my-plan/components/v3/PlanFeedbackCard.tsx", import.meta.url),
  "utf8",
);
const reviewSheet = readFileSync(
  new URL("../../../features/my-plan/components/v3/ReviewSheet.tsx", import.meta.url),
  "utf8",
);
const attendanceRoute = readFileSync(
  new URL("../../../app/api/plan/experiences/route.ts", import.meta.url),
  "utf8",
);
const feedbackRoute = readFileSync(
  new URL("../../../app/api/plan/experiences/[id]/feedback/route.ts", import.meta.url),
  "utf8",
);
const engagementWeights = readFileSync(
  new URL("../../discovery/engagementWeights.ts", import.meta.url),
  "utf8",
);
const experienceModel = schema.match(/model Experience \{[\s\S]*?\n\}/)?.[0] ?? "";

assert.match(schema, /model Experience[\s\S]*sourcePlanItemId\s+String\s+@unique/);
assert.doesNotMatch(experienceModel, /sourcePlanItem\s+PlanItem/);
assert.doesNotMatch(experienceModel, /activity\s+Activity/);
assert.doesNotMatch(migration, /^\s*UPDATE\s+/im);
assert.doesNotMatch(migration, /^\s*INSERT\s+INTO\s+"Experience"/im);
assert.match(schema, /idempotencyKey\s+String\?\s+@unique/);
assert.match(migration, /UserEvent_idempotencyKey_key/);
assert.match(analyticsService, /PrismaClientKnownRequestError/);
assert.match(analyticsService, /error\.code === "P2002"/);
assert.doesNotMatch(genericAnalyticsRoute, /idempotencyKey/);
assert.match(service, /date:\s*\{\s*gte:\s*oldestDate,\s*lt:\s*today\s*\}/);
assert.match(service, /while \(candidates\.length < take\)/);
assert.doesNotMatch(service, /take:\s*Math\.max\(take \* 4, 12\)/);
assert.match(service, /eventType:\s*"ATTENDED"/);
assert.doesNotMatch(reminder, /experience|ATTENDED|EXPERIENCE_FEEDBACK/i);
assert.doesNotMatch(digest, /experience|ATTENDED|EXPERIENCE_FEEDBACK/i);
// Desktop /me/plan check-in reuses the overlay PlanFeedbackCard (no parallel light UI).
assert.match(ui, /PlanFeedbackCard/);
assert.match(ui, /MY_PLAN_V3_TOKENS/);
assert.match(ui, /awaitingFeedback/);
assert.match(ui, /feedbackV1Enabled/);
assert.match(ui, /canCorrectAttendance/);
assert.doesNotMatch(ui, /<dialog/i);
assert.match(planFeedbackCard, /Как прошло\?/);
assert.match(reviewSheet, /MAX_FEEDBACK_REVIEW_LENGTH/);
assert.match(reviewSheet, /PhoneVerificationModal/);
assert.match(reviewSheet, /onVerified/);
assert.match(planFeedbackCard, /3000/);
assert.match(planFeedbackCard, /min-h-11/);
assert.match(attendanceRoute, /getCurrentUser/);
assert.match(attendanceRoute, /planItemId/);
assert.doesNotMatch(attendanceRoute, /entityId.*z\./);
assert.match(feedbackRoute, /z\.enum\(\["LIKE", "NEUTRAL", "DISLIKE"\]\)/);
assert.match(feedbackRoute, /MAX_EXPERIENCE_FEEDBACK_COMMENT_LENGTH/);
assert.match(feedbackRoute, /PHONE_NOT_VERIFIED/);
assert.match(feedbackRoute, /user\.phoneVerifiedAt/);
assert.match(service, /feedbackComment:\s*nextComment/);
assert.match(service, /const nextComment = input\.allowEditing && !comment \? existing\.feedbackComment : comment/);
assert.match(service, /allowEditing\?: boolean/);
assert.match(service, /allowCommentCompletion\?: boolean/);
assert.match(service, /canCompleteLegacyPlanComment\(/);
assert.match(service, /const canEdit = input\.allowEditing \|\| canCompleteComment/);
assert.match(schema, /feedbackComment\s+String\?/);
assert.doesNotMatch(engagementWeights, /ATTENDED|EXPERIENCE_FEEDBACK/);

assert.match(planFeedbackCard, /postExperienceFeedback\(experienceId, sentimentOf\(value\), "", value\)/);
assert.match(planFeedbackCard, /postPublicReview\(\{ experienceId: current\.kind === "rate" \? current\.experienceId : "" \}, rating, text\)/);
assert.match(reviewSheet, /result\.kind === "phone"/);
assert.match(reviewSheet, /onVerified=\{\(\) => \{/);
assert.match(planFeedbackCard, /aria-label="Закрыть вопрос о посещении"/);
assert.match(planFeedbackCard, /mamago:plan-feedback-snooze:/);
assert.match(planFeedbackCard, /new Set\(\[card\.id, activeCardId\]\)/);
assert.match(planFeedbackCard, /if \(activeCardId\.startsWith\("r:"\)\) onChanged\(\)/);
assert.match(planFeedbackCard, /if \(cards\.length === 0\) return null/);
assert.doesNotMatch(planFeedbackCard, /feedbackV1 && !comment\.trim\(\)/);


const confirmation = service.slice(service.indexOf("export async function confirmPlanExperience("), service.indexOf("export async function correctUnratedExperienceAttendance("));
assert.equal(confirmation.match(/planScopeFor\(/g)?.length, 1);
assert.doesNotMatch(confirmation, /activePlanScopeFor\(/);
assert.match(confirmation, /where: \{ id: input.planItemId, \.\.\.scope, \.\.\.NOT_CANCELLED \}/);
console.log("experience.contract.test.ts: OK");
