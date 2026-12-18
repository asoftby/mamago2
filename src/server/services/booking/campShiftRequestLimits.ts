import { createHash } from "node:crypto";
import { normalizePhoneToE164 } from "@/lib/phone/e164";
import { checkRateLimit } from "@/lib/security/rateLimit";

/**
 * Public camp-shift requests reach a business inbox and notifications, so a
 * caller is limited per trusted client IP and per normalized phone, like the
 * other public booking entry points. Keys are opaque hashes: neither the raw
 * phone nor the IP lands in the rate-limit table.
 */
export const CAMP_SHIFT_REQUESTS_PER_IP = 10;
export const CAMP_SHIFT_IP_WINDOW_MS = 10 * 60_000;
export const CAMP_SHIFT_REQUESTS_PER_PHONE = 5;
export const CAMP_SHIFT_PHONE_WINDOW_MS = 60 * 60_000;

export class CampShiftRequestLimitError extends Error {
  constructor() {
    super("Слишком много заявок. Попробуйте позже.");
    this.name = "CampShiftRequestLimitError";
  }
}

function opaque(prefix: string, value: string): string {
  return prefix + createHash("sha256").update(value).digest("hex").slice(0, 32);
}

export function campShiftPhoneLimitKey(phone: string): string {
  const normalized = normalizePhoneToE164(phone) || phone.replace(/\D/g, "");
  return opaque("camp_shift_request_phone:", normalized);
}

export function campShiftIpLimitKey(trustedIp: string | null): string {
  // Without a trusted IP every caller shares one key, matching booking_create.
  return trustedIp ? opaque("camp_shift_request_ip:", trustedIp) : "camp_shift_request_ip:unknown";
}

type RateLimiter = typeof checkRateLimit;

export async function consumeCampShiftRequestQuota(
  input: { phone: string; trustedIp: string | null },
  limiter: RateLimiter = checkRateLimit,
): Promise<void> {
  const ip = await limiter(campShiftIpLimitKey(input.trustedIp), CAMP_SHIFT_REQUESTS_PER_IP, CAMP_SHIFT_IP_WINDOW_MS);
  if (!ip.allowed) throw new CampShiftRequestLimitError();
  const phone = await limiter(campShiftPhoneLimitKey(input.phone), CAMP_SHIFT_REQUESTS_PER_PHONE, CAMP_SHIFT_PHONE_WINDOW_MS);
  if (!phone.allowed) throw new CampShiftRequestLimitError();
}
