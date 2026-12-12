import { z } from "zod";
import { MAX_FEEDBACK_REVIEW_LENGTH } from "./model";

export const publicReviewInput = z.object({
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().max(MAX_FEEDBACK_REVIEW_LENGTH).default(""),
  consent: z.literal(true),
}).strict();

export const publicReviewModerationInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), version: z.string().datetime() }).strict(),
  z.object({ action: z.literal("reject"), version: z.string().datetime(), reason: z.string().trim().min(1).max(500) }).strict(),
]);
