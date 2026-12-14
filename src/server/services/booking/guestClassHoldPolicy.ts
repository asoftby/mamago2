import { createHash } from "node:crypto";
import { normalizePhoneToE164 } from "@/lib/phone/e164";
import { checkRateLimit } from "@/lib/security/rateLimit";

/**
 * Anonymous «Занятия» seat holds (AUDIT LX-04).
 *
 * A guest hold blocks real capacity, so a guest is limited by seats per hold
 * and by holds per hour, counted per trusted client IP and per normalized
 * phone. Counters are Postgres-atomic (single upsert per key), so parallel
 * requests cannot exceed them. Signed-in users keep the existing behaviour.
 *
 * GUEST_CLASS_HOLD_MINUTES is the owner's product decision: the hold is also
 * the window in which the business may confirm (assertActiveBookingHold).
 */
export const GUEST_CLASS_MAX_SEATS = 5;
export const GUEST_CLASS_HOLD_MINUTES = 120;
export const SIGNED_IN_CLASS_HOLD_MINUTES = 120;
export const GUEST_CLASS_HOLDS_PER_HOUR = 3;
const HOUR_MS = 60 * 60_000;

export class GuestClassHoldLimitError extends Error {
  constructor(
    public readonly code: "GUEST_SEATS_LIMIT" | "GUEST_HOLDS_LIMIT",
    message: string,
  ) {
    super(message);
    this.name = "GuestClassHoldLimitError";
  }
}

export function classHoldMinutes(isGuest: boolean): number {
  return isGuest ? GUEST_CLASS_HOLD_MINUTES : SIGNED_IN_CLASS_HOLD_MINUTES;
}

export function assertGuestSeatLimit(isGuest: boolean, seats: number): void {
  if (isGuest && seats > GUEST_CLASS_MAX_SEATS) {
    throw new GuestClassHoldLimitError(
      "GUEST_SEATS_LIMIT",
      `Без входа можно записать не больше ${GUEST_CLASS_MAX_SEATS} мест. Войдите, чтобы записать больше.`,
    );
  }
}

/** Opaque key: the raw phone never lands in the rate-limit table. */
export function guestPhoneLimitKey(phone: string): string {
  const normalized = normalizePhoneToE164(phone) || phone.replace(/\D/g, "");
  return "class_hold_guest_phone:" + createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

type RateLimiter = typeof checkRateLimit;

/**
 * Consumes one guest hold from each available identity. A missing trusted IP
 * (TRUST_PROXY_HEADERS off) is skipped rather than pooled into one shared
 * key, which would throttle every guest together.
 */
export async function consumeGuestClassHoldQuota(
  input: { phone: string; trustedIp: string | null },
  limiter: RateLimiter = checkRateLimit,
): Promise<void> {
  const keys = [guestPhoneLimitKey(input.phone)];
  if (input.trustedIp) {
    keys.push("class_hold_guest_ip:" + createHash("sha256").update(input.trustedIp).digest("hex").slice(0, 32));
  }
  for (const key of keys) {
    const result = await limiter(key, GUEST_CLASS_HOLDS_PER_HOUR, HOUR_MS, { failClosed: true });
    if (!result.allowed) {
      throw new GuestClassHoldLimitError(
        "GUEST_HOLDS_LIMIT",
        "Слишком много записей без входа. Попробуйте позже или войдите в аккаунт.",
      );
    }
  }
}
