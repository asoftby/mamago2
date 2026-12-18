import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Who may leave feedback for a booking request.
 *
 * - A request created by a signed-in user: only that user.
 * - A guest request (no user): only a holder of the guest feedback token for
 *   that exact request. The token is an HMAC of the request id with a
 *   server-only secret (domain-separated), so nothing has to be stored and a
 *   token for one request is useless for any other.
 */
const TOKEN_DOMAIN = "booking-feedback:v1\0";
const TOKEN_LENGTH = 32;

function guestFeedbackSecret(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.OTP_SECRET?.trim();
  return secret && secret !== "YOUR_SECRET_HERE" ? secret : null;
}

function sign(bookingId: string, secret: string): string {
  return createHmac("sha256", secret).update(TOKEN_DOMAIN).update(bookingId).digest("base64url").slice(0, TOKEN_LENGTH);
}

/** Token for a guest feedback link. Returns null when no server secret is configured. */
export function createGuestFeedbackToken(
  bookingId: string,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = guestFeedbackSecret(env);
  if (!secret || !bookingId) return null;
  return sign(bookingId, secret);
}

export function isValidGuestFeedbackToken(
  bookingId: string,
  token: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const secret = guestFeedbackSecret(env);
  if (!secret || !bookingId || typeof token !== "string" || token.length !== TOKEN_LENGTH) return false;
  const expected = Buffer.from(sign(bookingId, secret));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function canLeaveBookingFeedback(
  input: {
    bookingId: string;
    bookingUserId: string | null;
    callerUserId: string | null;
    guestToken?: string | null;
  },
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (input.bookingUserId) return input.callerUserId === input.bookingUserId;
  return isValidGuestFeedbackToken(input.bookingId, input.guestToken, env);
}
