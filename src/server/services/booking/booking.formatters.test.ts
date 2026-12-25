import assert from "node:assert/strict";
import { buildBookingDisplay } from "./booking.formatters";

process.env.TZ = "UTC";
const display = buildBookingDisplay({
  offerId: "offer", offer: { title: "Лепка" }, customerName: "",
  session: { id: "booking", startsAt: "2027-01-13T09:00:00.000Z" },
} as unknown as Parameters<typeof buildBookingDisplay>[0]);
assert.equal(display.subtitle, "13 янв, 12:00", "slot time is shown in Minsk time on a UTC server");

console.log("booking.formatters: ok");
