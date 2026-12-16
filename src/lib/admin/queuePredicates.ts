import type { Prisma } from "@prisma/client";

/** Saved channel posts are not actionable until the model has processed them. */
export const WAITING_FOR_NORMALIZATION = {
  normalizeStatus: "PENDING",
  source: { type: "TELEGRAM_CHANNEL" },
} satisfies Prisma.ImportedRecordWhereInput;

/** Shared by the import inbox, its statistics and every navigation badge. */
export const IMPORT_PENDING_REVIEW_WHERE = {
  reviewStatus: "PENDING",
  NOT: WAITING_FOR_NORMALIZATION,
} satisfies Prisma.ImportedRecordWhereInput;

/** The moderation inbox handles events, not the other Activity types. */
export const MODERATION_PENDING_EVENT_WHERE = {
  type: "EVENT",
  status: "PENDING",
} satisfies Prisma.ActivityWhereInput;
