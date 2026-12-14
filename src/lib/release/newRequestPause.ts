/**
 * Server-side switch that pauses NEW public requests in «Занятия» (classes,
 * including camps) and «Праздники» (birthday) without a deploy.
 *
 * Scope (owner decision): only new requests are refused. Published pages and
 * direct links stay available, and existing requests keep their whole
 * lifecycle (business decisions, quotes, cancellations, reminders).
 *
 * A section is paused when its env flag is exactly "true" (case-insensitive),
 * and also while the section is not publicly released: a hidden section stays
 * reachable by direct link, but must not collect requests nobody will serve.
 * DEV/test environments count as released. Pure and edge-safe.
 */
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";

export type NewRequestSection = "classes" | "birthday";

const PAUSE_ENV_KEYS = {
  classes: "PAUSE_NEW_CLASS_REQUESTS",
  birthday: "PAUSE_NEW_BIRTHDAY_REQUESTS",
} as const satisfies Record<NewRequestSection, string>;

export const NEW_REQUESTS_PAUSED_MESSAGE =
  "Приём новых заявок в этом разделе временно приостановлен. Попробуйте позже.";

type Env = Record<string, string | undefined>;

export function isNewRequestSectionPaused(section: NewRequestSection, env: Env = process.env): boolean {
  if (env[PAUSE_ENV_KEYS[section]]?.trim().toLowerCase() === "true") return true;
  return !isDeferredPublicFeatureEnabled(section, env);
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
