/**
 * Server-side switch that pauses NEW public requests in «Занятия» (classes,
 * including camps) and «Праздники» (birthday) without a deploy.
 *
 * Scope (owner decision): only new requests are refused. Published pages and
 * direct links stay available, and existing requests keep their whole
 * lifecycle (business decisions, quotes, cancellations, reminders).
 *
 * Off by default; a section is paused only when its env flag is exactly
 * "true" (case-insensitive). Pure and edge-safe.
 */
export type NewRequestSection = "classes" | "birthday";

const PAUSE_ENV_KEYS = {
  classes: "PAUSE_NEW_CLASS_REQUESTS",
  birthday: "PAUSE_NEW_BIRTHDAY_REQUESTS",
} as const satisfies Record<NewRequestSection, string>;

export const NEW_REQUESTS_PAUSED_MESSAGE =
  "Приём новых заявок в этом разделе временно приостановлен. Попробуйте позже.";

type Env = Record<string, string | undefined>;

export function isNewRequestSectionPaused(section: NewRequestSection, env: Env = process.env): boolean {
  return env[PAUSE_ENV_KEYS[section]]?.trim().toLowerCase() === "true";
}

/** Offer product type → the section whose switch governs new requests. */
export function newRequestSectionForProductType(productType: string | null | undefined): NewRequestSection | null {
  if (productType === "ONE_TIME_ACTIVITY" || productType === "REGULAR_ACTIVITY" || productType === "CAMP") return "classes";
  if (productType === "PARTY_SERVICE" || productType === "PARTY_PACKAGE") return "birthday";
  return null;
}

export function isNewRequestPausedForProductType(productType: string | null | undefined, env: Env = process.env): boolean {
  const section = newRequestSectionForProductType(productType);
  return section !== null && isNewRequestSectionPaused(section, env);
}
