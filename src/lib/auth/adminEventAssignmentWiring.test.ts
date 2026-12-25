import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync("src/app/api/admin/events/[id]/assign-business/route.ts", "utf8");
const editor = readFileSync("src/app/api/business/events/[id]/route.ts", "utf8");
const listing = readFileSync("src/app/admin/content/events/page.tsx", "utf8");
const bookingQuery = readFileSync("src/server/services/booking/bookingQuery.service.ts", "utf8");
const booking = readFileSync("src/server/services/booking/booking.service.ts", "utf8");

assert.match(route, /user\.role !== "ADMIN"/);
assert.match(route, /verificationStatus: "APPROVED"/);
assert.match(route, /expectedBusinessId/);
assert.match(route, /EVENT_BUSINESS_ASSIGNED/);
assert.match(route, /logAdminAudit/);
assert.doesNotMatch(route, /bookingRequest\.(update|updateMany|delete)/);
assert.match(editor, /USE_ADMIN_EVENT_ASSIGNMENT/);
assert.match(listing, /Назначить бизнес/);
assert.match(booking, /businessId: activity\.businessId/);
assert.match(bookingQuery, /where: \{ id: bookingId, businessId/);
assert.match(bookingQuery, /where: \{ businessId, bookingRequestId/);
// The reassignment API only changes Activity.businessId; old BookingRequest
// rows retain their original businessId, and queries scope by that column.
assert.match(route, /tx\.activity\.updateMany/);
assert.doesNotMatch(route, /tx\.bookingRequest\./);
console.log("admin event assignment wiring: OK");
