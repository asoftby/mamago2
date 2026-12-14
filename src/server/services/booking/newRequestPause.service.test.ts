/**
 * Runtime check: with the switch on, public class and camp requests are
 * refused before any database access (no DATABASE_URL is needed).
 */
import assert from "node:assert/strict";

process.env.PAUSE_NEW_CLASS_REQUESTS = "true";
process.env.DATABASE_URL ||= "postgresql://invalid:invalid@127.0.0.1:1/invalid";

async function main() {
  const { createPublicClassSlotBooking, createCampShiftBooking, NewRequestsPausedError, BookingValidationError } =
    await import("./booking.service");
  const customer = { customerName: "Тест", customerPhone: "+375291112233" };
  await assert.rejects(createPublicClassSlotBooking({
    offerId: "offer_x", startsAt: new Date(), endsAt: new Date(Date.now() + 3_600_000), seats: 1, ...customer,
  }), (error: unknown) => error instanceof NewRequestsPausedError && error instanceof BookingValidationError);
  await assert.rejects(createCampShiftBooking({
    offerId: "offer_x", campShift: { id: "shift_x" }, ...customer,
  } as Parameters<typeof createCampShiftBooking>[0]), NewRequestsPausedError);
  // A section that is hidden on PROD refuses too, without the pause switch.
  delete process.env.PAUSE_NEW_CLASS_REQUESTS;
  Object.assign(process.env, { APP_ENV: "production" });
  delete process.env.ENABLE_PUBLIC_CLASSES;
  await assert.rejects(createCampShiftBooking({
    offerId: "offer_x", campShift: { id: "shift_x" }, ...customer,
  } as Parameters<typeof createCampShiftBooking>[0]), NewRequestsPausedError);
  console.log("newRequestPause.service.test.ts: OK");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
