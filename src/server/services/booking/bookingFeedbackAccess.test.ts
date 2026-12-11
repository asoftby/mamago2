import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canLeaveBookingFeedback,
  createGuestFeedbackToken,
  isValidGuestFeedbackToken,
} from "./bookingFeedbackAccess";

const env = { OTP_SECRET: "synthetic_feedback_test_secret_20261202" };
const otherEnv = { OTP_SECRET: "another_synthetic_secret_20261202" };

// Signed-in requester: only that user, never anonymous or another user, token irrelevant.
const owned = { bookingId: "bk_owned_1", bookingUserId: "user_a" };
assert.equal(canLeaveBookingFeedback({ ...owned, callerUserId: "user_a" }, env), true);
assert.equal(canLeaveBookingFeedback({ ...owned, callerUserId: null }, env), false, "anonymous caller is refused");
assert.equal(canLeaveBookingFeedback({ ...owned, callerUserId: "user_b" }, env), false, "another user is refused");
assert.equal(
  canLeaveBookingFeedback({ ...owned, callerUserId: null, guestToken: createGuestFeedbackToken("bk_owned_1", env) }, env),
  false,
  "a guest token does not open a signed-in user's request",
);

// Guest request: only with the token for exactly this request.
const guest = { bookingId: "bk_guest_1", bookingUserId: null };
const token = createGuestFeedbackToken("bk_guest_1", env);
assert.ok(token && token.length === 32);
assert.doesNotMatch(token, /bk_guest_1/);
assert.equal(canLeaveBookingFeedback({ ...guest, callerUserId: null, guestToken: token }, env), true);
assert.equal(canLeaveBookingFeedback({ ...guest, callerUserId: "user_x", guestToken: token }, env), true);
assert.equal(canLeaveBookingFeedback({ ...guest, callerUserId: null }, env), false, "no token is refused");
assert.equal(canLeaveBookingFeedback({ ...guest, callerUserId: "user_x" }, env), false, "signed-in stranger without token is refused");
assert.equal(
  canLeaveBookingFeedback({ ...guest, callerUserId: null, guestToken: createGuestFeedbackToken("bk_guest_2", env) }, env),
  false,
  "a token for another request is refused",
);
assert.equal(isValidGuestFeedbackToken("bk_guest_1", token, otherEnv), false, "token is bound to the server secret");
assert.equal(isValidGuestFeedbackToken("bk_guest_1", token!.slice(0, 31) + "x", env), false);
assert.equal(isValidGuestFeedbackToken("bk_guest_1", "", env), false);
// Without a configured secret guest feedback fails closed.
assert.equal(createGuestFeedbackToken("bk_guest_1", {}), null);
assert.equal(isValidGuestFeedbackToken("bk_guest_1", token, {}), false);

// Wiring: the service checks access before writing, and the route forwards the token.
const service = readFileSync("src/server/services/booking/bookingFeedback.service.ts", "utf8");
const checkAt = service.indexOf("canLeaveBookingFeedback(");
const createAt = service.indexOf("prisma.bookingFeedback.create(");
assert.ok(checkAt > 0 && createAt > checkAt, "access is checked before feedback is stored");
assert.doesNotMatch(service, /if \(input\.userId && booking\.userId && booking\.userId !== input\.userId\)/);
const route = readFileSync("src/app/api/bookings/[id]/feedback/route.ts", "utf8");
assert.match(route, /guestToken: parsed\.data\.token/);

console.log("bookingFeedbackAccess.test.ts: OK");
