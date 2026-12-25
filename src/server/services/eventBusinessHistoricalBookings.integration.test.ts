import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { POST } from "@/app/api/admin/events/[id]/assign-business/route";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import prisma from "@/lib/prisma";
import { getBusinessBookingById } from "./booking/bookingQuery.service";
import { requireDirectThreadAccess, DirectAccessError } from "@/lib/auth/directAccess";
import { canManageActivityById } from "@/lib/auth/activityAccess";
import { executeEventSessionChange, EventSessionChangeError } from "./events/eventSessionChange.service";
import { replaceActivitySessionsFromScheduleJson } from "@/lib/business/syncEventActivitySessions";
import { hasForeignActiveSessionBookings, withdrawnSessionsForSchedule } from "./events/foreignSessionBookings";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";

async function assignEvent(
  eventId: string,
  body: { businessId: string; expectedBusinessId: string | null; reason: string },
  token?: string,
) {
  const path = `/api/admin/events/${eventId}/assign-business`;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const request = new NextRequest(`http://localhost${path}`, {
    method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never,
      () => POST(request, { params: Promise.resolve({ id: eventId }) })));
}

test("admin event assignment keeps historical bookings and blocks foreign session cancel", async () => {
  const user = (role: "USER" | "MODERATOR" | "ADMIN") =>
    prisma.user.create({ data: { email: `${role}-${randomUUID()}@example.test`, role } });
  const admin = await user("ADMIN");
  const moderator = await user("MODERATOR");
  const previousOwner = await user("USER");
  const nextOwner = await user("USER");
  const venueOwner = await user("USER");
  const ineligibleOwner = await user("USER");
  const customer = await user("USER");
  const previousBusiness = await prisma.business.create({
    data: { ownerUserId: previousOwner.id, name: "Previous organizer", verificationStatus: "APPROVED" },
  });
  const nextBusiness = await prisma.business.create({
    data: { ownerUserId: nextOwner.id, name: "Next organizer", verificationStatus: "APPROVED" },
  });
  const ineligible = await prisma.business.create({
    data: { ownerUserId: ineligibleOwner.id, name: "Draft organizer", verificationStatus: "DRAFT" },
  });
  await prisma.businessMember.createMany({
    data: [
      { userId: previousOwner.id, businessId: previousBusiness.id, role: "OWNER" },
      { userId: nextOwner.id, businessId: nextBusiness.id, role: "OWNER" },
    ],
  });
  const venueBusiness = await prisma.business.create({
    data: { ownerUserId: venueOwner.id, name: "Venue owner", verificationStatus: "APPROVED" },
  });
  await prisma.businessMember.create({
    data: { userId: venueOwner.id, businessId: venueBusiness.id, role: "OWNER" },
  });
  const place = await prisma.place.create({
    data: {
      title: "Independent venue", shortDesc: "Fixture", createdByUserId: venueOwner.id,
      ownerBusinessId: venueBusiness.id, status: "PUBLISHED",
    },
  });
  const date = getLocalDateKey(new Date(Date.now() + 8 * 86400_000));
  const startsAt = localWallClockToUtc(date, "12:00");
  const otherAt = localWallClockToUtc(date, "15:00");
  const schedule = {
    durationMinutes: 60, participationMode: "time-slots",
    timeSlots: { dates: [{ isoDate: date, slots: [
      { startTime: "12:00", endTime: "13:00", capacity: 4 },
      { startTime: "15:00", endTime: "16:00", capacity: 4 },
    ] }] },
    scheduleItems: [
      { date, startTime: "12:00", endTime: "13:00" },
      { date, startTime: "15:00", endTime: "16:00" },
    ],
  };
  const event = await prisma.activity.create({
    data: {
      ownerUserId: previousOwner.id, businessId: previousBusiness.id, placeId: place.id,
      title: "Assignable event", shortDesc: "Fixture", type: "EVENT", status: "PUBLISHED",
      scheduleMode: "MULTI_DATE", scheduleJson: schedule, bookingEnabled: true,
      bookingMode: "USE_PUBLICATION_SLOTS",
    },
  });
  await replaceActivitySessionsFromScheduleJson({ prisma, activityId: event.id, scheduleJson: schedule });
  const session = await prisma.activitySession.findFirstOrThrow({
    where: { activityId: event.id, startsAt },
  });
  const other = await prisma.activitySession.findFirstOrThrow({
    where: { activityId: event.id, startsAt: otherAt },
  });
  const booking = await prisma.bookingRequest.create({
    data: {
      businessId: previousBusiness.id, userId: customer.id, publicationType: "EVENT",
      activityId: event.id, selectedSessionId: session.id, status: "CONFIRMED",
      customerName: "Historical customer", customerPhone: "+375290000001",
    },
  });
  const thread = await prisma.directThread.create({
    data: {
      publicationType: "EVENT", activityId: event.id, businessId: previousBusiness.id,
      customerUserId: customer.id, bookingRequestId: booking.id,
    },
  });

  try {
    const adminToken = await createSession(admin.id);
    const moderatorToken = await createSession(moderator.id);
    const payload = {
      businessId: nextBusiness.id, expectedBusinessId: previousBusiness.id, reason: "Manual reassignment",
    };
    assert.equal((await assignEvent(event.id, payload)).status, 401);
    assert.equal((await assignEvent(event.id, payload, moderatorToken)).status, 403);
    const ineligibleAssign = await assignEvent(event.id, {
      ...payload, businessId: ineligible.id,
    }, adminToken);
    assert.equal(ineligibleAssign.status, 409);
    assert.deepEqual(await ineligibleAssign.json(), { error: "BUSINESS_NOT_ELIGIBLE" });

    const raced = await Promise.all([
      assignEvent(event.id, payload, adminToken),
      assignEvent(event.id, { ...payload, businessId: venueBusiness.id }, adminToken),
    ]);
    assert.deepEqual(raced.map((result) => result.status).sort(), [200, 409]);
    const winnerId = (await prisma.activity.findUniqueOrThrow({ where: { id: event.id } })).businessId;
    assert.ok(winnerId === nextBusiness.id || winnerId === venueBusiness.id);
    if (winnerId !== nextBusiness.id) {
      const retry = await assignEvent(event.id, {
        businessId: nextBusiness.id, expectedBusinessId: winnerId, reason: "Manual reassignment",
      }, adminToken);
      assert.equal(retry.status, 200);
    }
    assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: event.id } })).businessId, nextBusiness.id);
    assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: event.id } })).ownerUserId, previousOwner.id);
    assert.equal(await canManageActivityById(
      { id: previousOwner.id, role: "USER", status: "ACTIVE", deletedAt: null } as never,
      event.id,
    ), false);
    assert.equal(await canManageActivityById(
      { id: nextOwner.id, role: "USER", status: "ACTIVE", deletedAt: null } as never,
      event.id,
    ), true);
    assert.equal(await canManageActivityById(
      { id: venueOwner.id, role: "USER", status: "ACTIVE", deletedAt: null } as never,
      event.id,
    ), false);
    assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } })).businessId, previousBusiness.id);
    assert.equal((await prisma.directThread.findUniqueOrThrow({ where: { id: thread.id } })).businessId, previousBusiness.id);

    assert.equal(await getBusinessBookingById(booking.id, nextBusiness.id), null);
    assert.equal((await getBusinessBookingById(booking.id, previousBusiness.id))?.customerName, "Historical customer");
    await requireDirectThreadAccess(
      { id: previousOwner.id, role: "USER", status: "ACTIVE", deletedAt: null } as never,
      thread.id,
    );
    await assert.rejects(
      () => requireDirectThreadAccess(
        { id: nextOwner.id, role: "USER", status: "ACTIVE", deletedAt: null } as never,
        thread.id,
      ),
      (error: unknown) => error instanceof DirectAccessError && error.status === 403,
    );

    const current = await prisma.activity.findUniqueOrThrow({ where: { id: event.id } });
    await assert.rejects(
      executeEventSessionChange(prisma, {
        activityId: event.id, businessId: nextBusiness.id, actorUserId: nextOwner.id,
        sessionId: session.id, requestKey: randomUUID(),
        expectedActivityUpdatedAt: current.updatedAt, action: { kind: "CANCEL" },
      }),
      (error: unknown) => error instanceof EventSessionChangeError && error.code === "FOREIGN_SESSION_BOOKINGS",
    );
    await assert.rejects(
      executeEventSessionChange(prisma, {
        activityId: event.id, businessId: previousBusiness.id, actorUserId: previousOwner.id,
        sessionId: session.id, requestKey: randomUUID(),
        expectedActivityUpdatedAt: current.updatedAt, action: { kind: "CANCEL" },
      }),
      (error: unknown) => error instanceof EventSessionChangeError && error.code === "FORBIDDEN",
    );
    const remainingSchedule = {
      ...schedule,
      timeSlots: { dates: [{ isoDate: date, slots: [{ startTime: "15:00", endTime: "16:00", capacity: 4 }] }] },
      scheduleItems: [{ date, startTime: "15:00", endTime: "16:00" }],
    };
    const activeSessions = await prisma.activitySession.findMany({
      where: { activityId: event.id, withdrawnAt: null },
      select: { id: true, startsAt: true, withdrawnAt: true },
    });
    const removed = withdrawnSessionsForSchedule(activeSessions, remainingSchedule);
    assert.deepEqual(removed.map((row) => row.id), [session.id]);
    const blocked = (currentBusinessId: string, sessions = removed) =>
      hasForeignActiveSessionBookings(prisma, { activityId: event.id, sessions, currentBusinessId });
    assert.equal(await blocked(nextBusiness.id), true);
    assert.equal(await blocked(previousBusiness.id), false);
    assert.equal(await blocked(nextBusiness.id, [other]), false, "a session without previous requests stays editable");
    assert.equal((await prisma.activitySession.findUniqueOrThrow({ where: { id: session.id } })).withdrawnAt, null);

    const nextBooking = await prisma.bookingRequest.create({
      data: {
        businessId: nextBusiness.id, publicationType: "EVENT", activityId: event.id,
        selectedSessionId: other.id, status: "NEW",
        customerName: "New customer", customerPhone: "+375290000002",
      },
    });
    assert.equal(await getBusinessBookingById(nextBooking.id, previousBusiness.id), null);
    assert.equal((await getBusinessBookingById(nextBooking.id, nextBusiness.id))?.customerName, "New customer");

    const replay = await (await assignEvent(event.id, {
      businessId: nextBusiness.id, expectedBusinessId: nextBusiness.id, reason: "Manual reassignment",
    }, adminToken)).json();
    assert.equal(replay.success, true);
    assert.equal(replay.changed, false);
    const logs = await prisma.adminAuditLog.findMany({
      where: { entityType: "ACTIVITY", entityId: event.id, action: "EVENT_BUSINESS_ASSIGNED" },
    });
    assert.ok(logs.length >= 1);
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { entityType: "ACTIVITY", entityId: event.id } });
    await prisma.directThread.deleteMany({ where: { activityId: event.id } });
    await prisma.bookingRequest.deleteMany({ where: { activityId: event.id } });
    await prisma.activitySession.deleteMany({ where: { activityId: event.id } });
    await prisma.activity.delete({ where: { id: event.id } });
    await prisma.place.delete({ where: { id: place.id } });
    await prisma.businessMember.deleteMany({
      where: { businessId: { in: [previousBusiness.id, nextBusiness.id, venueBusiness.id] } },
    });
    await prisma.business.deleteMany({
      where: { id: { in: [previousBusiness.id, nextBusiness.id, ineligible.id, venueBusiness.id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [admin.id, moderator.id, previousOwner.id, nextOwner.id, venueOwner.id, ineligibleOwner.id, customer.id] } },
    });
    await prisma.$disconnect();
  }
});
