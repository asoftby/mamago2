import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { POST } from "@/app/api/admin/events/[id]/assign-business/route";
import { canManageActivityById } from "@/lib/auth/activityAccess";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import prisma from "@/lib/prisma";
import { getBusinessBookingById, updateBookingStatus, BookingOwnershipError } from "./booking/bookingQuery.service";
import { getBusinessBookingDecisionAvailability } from "./booking/bookingDecisionAvailability.service";
import { createPublicBooking } from "./booking/booking.service";
import { addDaysLocal } from "@/lib/date/localDateKey";
import { sessionChangeScope } from "./events/eventSessionChangeRecipients";

const db = process.env.DATABASE_URL;
if (!db || !["localhost", "127.0.0.1"].includes(new URL(db).hostname)) {
  throw new Error("Assignment tests require disposable localhost PostgreSQL");
}

async function assign(id: string, businessId: string, expectedBusinessId: string | null, token?: string, origin = "http://localhost") {
  const path = `/api/admin/events/${id}/assign-business`;
  const cookies = { get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; } };
  const request = new NextRequest(`http://localhost${path}`, {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ businessId, expectedBusinessId, reason: "Synthetic administrative assignment" }),
  });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never,
      () => POST(request, { params: Promise.resolve({ id }) })));
}

test("admin can assign/reassign event without moving historical bookings; same venue never grants access", async () => {
  const user = (role: "USER" | "MODERATOR" | "ADMIN") =>
    prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role } });
  const admin = await user("ADMIN");
  const moderator = await user("MODERATOR");
  const owners = await Promise.all([user("USER"), user("USER"), user("USER")]);
  const businesses = await Promise.all(owners.map((owner, index) => prisma.business.create({
    data: { ownerUserId: owner.id, name: "Synthetic event business", verificationStatus: index === 2 ? "DRAFT" : "APPROVED", operationalStatus: "ACTIVE" },
  })));
  const [original, target, ineligible] = businesses;
  await prisma.businessMember.createMany({ data: businesses.map((business, i) => ({
    businessId: business.id, userId: owners[i].id, role: "OWNER", isActive: true,
  })) });
  const place = await prisma.place.create({ data: {
    title: "Synthetic venue", shortDesc: "Fixture", createdByUserId: owners[0].id, ownerBusinessId: original.id,
  } });
  const event = await prisma.activity.create({ data: {
    type: "EVENT", title: "Synthetic event", shortDesc: "Fixture", ownerUserId: owners[0].id,
    placeId: place.id, businessId: original.id, status: "PUBLISHED", scheduleMode: "ALWAYS",
    bookingEnabled: true, bookingMode: "REQUEST_ONLY",
  } });
  const booking = await prisma.bookingRequest.create({ data: {
    businessId: original.id, activityId: event.id, publicationType: "EVENT",
    customerName: "Synthetic previous customer", customerPhone: "+375290000000", status: "NEW",
  } });
  try {
    const adminToken = await createSession(admin.id);
    const moderatorToken = await createSession(moderator.id);
    assert.equal((await assign(event.id, target.id, original.id)).status, 401);
    assert.equal((await assign(event.id, target.id, original.id, moderatorToken)).status, 403);
    assert.equal((await assign(event.id, target.id, original.id, adminToken, "https://foreign.example")).status, 403);
    assert.equal((await assign(event.id, ineligible.id, original.id, adminToken)).status, 409);
    const result = await assign(event.id, target.id, original.id, adminToken);
    assert.equal(result.status, 200);
    assert.equal((await assign(event.id, original.id, original.id, adminToken)).status, 409);
    assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: event.id } })).businessId, target.id);
    assert.equal(await prisma.activity.count({ where: { id: event.id, ...sessionChangeScope(original.id) } }), 0);
    assert.equal(await prisma.activity.count({ where: { id: event.id, ...sessionChangeScope(target.id) } }), 1);
    assert.equal(await canManageActivityById(owners[0], event.id), false);
    assert.equal(await canManageActivityById(owners[1], event.id), true);
    assert.equal(await getBusinessBookingById(booking.id, target.id), null);
    assert.equal((await getBusinessBookingById(booking.id, original.id))?.customerName, "Synthetic previous customer");
    assert.equal(await getBusinessBookingDecisionAvailability(prisma, booking.id, target.id), null);
    assert.equal((await getBusinessBookingDecisionAvailability(prisma, booking.id, original.id))?.canConfirm, true);
    await assert.rejects(updateBookingStatus(booking.id, target.id, "CONFIRMED"), BookingOwnershipError);
    await updateBookingStatus(booking.id, original.id, "CONFIRMED");
    const persisted = await prisma.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } });
    assert.equal(persisted.businessId, original.id);
    assert.equal(persisted.status, "CONFIRMED");
    const logs = await prisma.adminAuditLog.findMany({ where: { entityType: "ACTIVITY", entityId: event.id } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].actorId, admin.id);
    assert.deepEqual(logs[0].before, { businessId: original.id });
    assert.deepEqual(logs[0].after, { businessId: target.id });
    assert.equal((await assign(event.id, target.id, target.id, adminToken)).status, 200);
    const fresh = await createPublicBooking({
      publicationType: "EVENT", publicationId: event.id, requestedDate: addDaysLocal(new Date(), 2),
      customerName: "Synthetic new customer", customerPhone: "+375290000001",
    });
    assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: fresh.bookingId } })).businessId, target.id);
    // Initial assignment of editorial/imported content, two concurrent writers.
    const unassigned = await prisma.activity.create({ data: {
      type: "EVENT", title: "Editorial event", shortDesc: "Fixture", ownerUserId: admin.id, placeId: place.id,
      status: "DRAFT", scheduleMode: "ALWAYS",
    } });
    try {
      const results = await Promise.all([original.id, target.id].map(id => assign(unassigned.id, id, null, adminToken)));
      assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
      const winner = results.findIndex(r => r.status === 200) === 0 ? original.id : target.id;
      assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: unassigned.id } })).businessId, winner);
      assert.equal(await prisma.adminAuditLog.count({ where: { entityType: "ACTIVITY", entityId: unassigned.id } }), 1);
    } finally {
      await prisma.adminAuditLog.deleteMany({ where: { entityType: "ACTIVITY", entityId: unassigned.id } });
      await prisma.activity.delete({ where: { id: unassigned.id } });
    }
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { entityType: "ACTIVITY", entityId: event.id } });
    await prisma.bookingRequest.deleteMany({ where: { activityId: event.id } });
    await prisma.activity.delete({ where: { id: event.id } });
    await prisma.place.delete({ where: { id: place.id } });
    await prisma.businessMember.deleteMany({ where: { businessId: { in: businesses.map(b => b.id) } } });
    await prisma.business.deleteMany({ where: { id: { in: businesses.map(b => b.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, moderator.id, ...owners.map(o => o.id)] } } });
    await prisma.$disconnect();
  }
});
