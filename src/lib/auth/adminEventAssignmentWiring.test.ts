import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync("src/app/api/admin/events/[id]/assign-business/route.ts", "utf8");
const service = readFileSync("src/server/services/eventBusinessAssignment.service.ts", "utf8");
const editor = readFileSync("src/app/api/business/events/[id]/route.ts", "utf8");
const createRoute = readFileSync("src/app/api/business/events/route.ts", "utf8");
const listing = readFileSync("src/app/admin/content/events/page.tsx", "utf8");
const bookingQuery = readFileSync("src/server/services/booking/bookingQuery.service.ts", "utf8");
const booking = readFileSync("src/server/services/booking/booking.service.ts", "utf8");
const sessionChange = readFileSync("src/server/services/events/eventSessionChange.service.ts", "utf8");
const sessionScope = readFileSync("src/server/services/events/eventSessionChangeRecipients.ts", "utf8");
const bookingRecipient = readFileSync("src/app/api/business/events/booking-recipient/route.ts", "utf8");
const activitiesV2Create = readFileSync("src/app/api/business/activities-v2/route.ts", "utf8");
const activitiesV2Patch = readFileSync("src/app/api/business/activities-v2/[id]/route.ts", "utf8");

assert.match(route, /user\.role !== "ADMIN"/);
assert.match(service, /verificationStatus" = 'APPROVED'/);
assert.match(service, /expectedBusinessId/);
assert.match(service, /EVENT_BUSINESS_ASSIGNED/);
assert.match(service, /logAdminAudit/);
assert.match(service, /FOR UPDATE/);
assert.match(service, /FOR SHARE/);
assert.doesNotMatch(service, /bookingRequest\.(update|updateMany|delete)/);
assert.match(editor, /USE_ADMIN_EVENT_ASSIGNMENT/);
assert.match(editor, /assertNoForeignActiveSessionBookings/);
assert.match(editor, /lockEventBusinessForWrite/);
assert.match(editor, /assertLockedEventBusiness/);
assert.match(createRoute, /needsUserBusinessFallback = requestedBusinessId == null/);
assert.match(bookingRecipient, /placeOwnerBusinessId: null/);
assert.doesNotMatch(bookingRecipient, /staff && !place\?\.ownerBusinessId/);
assert.match(activitiesV2Create, /type === "EVENT"/);
assert.match(activitiesV2Patch, /nextType !== "EVENT"/);
assert.match(listing, /Назначить бизнес/);
assert.match(listing, /activity\.business\?\.name/);
assert.match(booking, /businessId: activity\.businessId/);
assert.match(bookingQuery, /where: \{ id: bookingId, businessId/);
assert.match(bookingQuery, /where: \{ businessId, bookingRequestId/);
assert.match(sessionChange, /FOREIGN_SESSION_BOOKINGS/);
assert.match(sessionScope, /return \{ type: "EVENT", businessId \}/);
assert.doesNotMatch(sessionScope, /ownerBusinessId: businessId/);
// The reassignment API only changes Activity.businessId; old BookingRequest
// rows retain their original businessId, and queries scope by that column.
assert.match(service, /tx\.activity\.updateMany/);
assert.doesNotMatch(service, /tx\.bookingRequest\./);
console.log("admin event assignment wiring: OK");
