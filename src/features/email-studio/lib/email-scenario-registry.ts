/**
 * Read-only discovery registry for Email Studio (#1586, phase A).
 * NotificationType enumerates potential notification events, NOT verified email sends.
 * Runtime channel policy, preferences, configuration and delivery must be audited
 * before any entry is promoted to a confirmed outgoing email scenario.
 * No sending or template-selection behavior depends on this registry.
 */
import type { NotificationType } from "@prisma/client";

export type EmailScenario = {
  id: string;
  title: string;
  source: string;
  audience: "USER" | "BUSINESS" | "ADMIN" | "UNKNOWN";
  verification: "CODE_PATH" | "CHANNEL_NOT_VERIFIED";
  templateSource: "REACT" | "NOTIFICATION";
};

export const DIRECT_EMAIL_SCENARIOS: readonly EmailScenario[] = [
  { id: "VERIFY_EMAIL", title: "Подтверждение email", source: "src/features/email/templates/verify-email.tsx", audience: "USER", verification: "CODE_PATH", templateSource: "REACT" },
  { id: "RESET_PASSWORD", title: "Восстановление пароля", source: "src/features/email/templates/password-reset.tsx", audience: "USER", verification: "CODE_PATH", templateSource: "REACT" },
  { id: "WELCOME_EMAIL", title: "Приветственное письмо", source: "emails/mamago-welcome.tsx", audience: "USER", verification: "CODE_PATH", templateSource: "REACT" },
  { id: "BUSINESS_INVITE", title: "Приглашение в команду бизнеса", source: "src/features/email/templates/business-invite.tsx", audience: "USER", verification: "CODE_PATH", templateSource: "REACT" },
  { id: "FAMILY_INVITE", title: "Приглашение в семью", source: "src/features/email/templates/family-invite.tsx", audience: "USER", verification: "CODE_PATH", templateSource: "REACT" },
];

/** Candidates only: an in-app notification does not imply email delivery. */
export const NOTIFICATION_EMAIL_CANDIDATES: readonly NotificationType[] = [
  "SYSTEM_INFO",
  "FEATURE_UPDATE",
  "BUSINESS_NEWS",
  "MODERATION_RESULT",
  "BUSINESS_ACTION_REQUIRED",
  "BOOKING_REQUEST",
  "LEAD_CREATED",
  "PLAN_REMINDER",
  "UPCOMING_EVENT",
  "COMMENT_REPLY",
  "SECURITY_ALERT",
  "PAYMENT_INFO",
  "CONTENT_PUBLISHED",
  "CONTENT_REJECTED",
  "PLACE_APPROVED",
  "PLACE_NEEDS_CHANGES",
  "PLACE_REJECTED",
  "ACTIVITY_APPROVED",
  "ACTIVITY_NEEDS_CHANGES",
  "ACTIVITY_REJECTED",
  "SYSTEM",
  "PLACE_UPDATE_APPROVED",
  "PLACE_UPDATE_NEEDS_REVISION",
  "PLACE_UPDATE_REJECTED",
  "PLACE_IMPROVEMENT_REQUESTED",
  "OFFER_APPROVED",
  "OFFER_NEEDS_CHANGES",
  "OFFER_REJECTED",
  "BUSINESS_VERIFIED",
  "BUSINESS_REJECTED",
  "BUSINESS_NEEDS_INFO",
  "BUSINESS_VERIFICATION_SUBMITTED",
  "WELCOME",
  "REMINDER",
  "PLAN_TOMORROW_DIGEST",
  "RECOMMENDATION",
  "BUSINESS_APPLICATION_CREATED",
  "ADMIN_MODERATION_ITEM_CREATED",
  "NEWS",
  "ANNOUNCEMENT",
  "BOOKING_CREATED",
  "BOOKING_SUBMITTED",
  "BOOKING_STALE",
  "BOOKING_NEEDS_ATTENTION",
  "BOOKING_CONFIRMED",
  "BOOKING_CANCELLED",
  "BOOKING_COMPLETED",
  "BOOKING_FEEDBACK_REQUEST",
  "DIRECT_THREAD_CREATED",
  "DIRECT_NEW_MESSAGE",
  "DIRECT_COMPLAINT_OPENED",
  "DIRECT_COMPLAINT_RESOLVED",
  "DIRECT_CLIENT_WAITING",
  "SUPPORT_BUSINESS_REPLY",
  "SUPPORT_STAFF_MESSAGE",
  "IMPORT_CHANNELS_DIGEST",
  "BUSINESS_CONTENT_ASSISTANT",
] satisfies readonly NotificationType[];

export const EMAIL_SCENARIO_REGISTRY: readonly EmailScenario[] = [
  ...DIRECT_EMAIL_SCENARIOS,
  ...NOTIFICATION_EMAIL_CANDIDATES.map((id) => ({
    id: `NOTIFICATION:${id}`,
    title: id.replaceAll("_", " "),
    source: "src/lib/email/notificationEmailTemplates.ts",
    audience: "UNKNOWN" as const,
    verification: "CHANNEL_NOT_VERIFIED" as const,
    templateSource: "NOTIFICATION" as const,
  })),
];
