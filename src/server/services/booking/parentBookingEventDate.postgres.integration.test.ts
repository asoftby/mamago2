import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import prisma from "@/lib/prisma";
import { getParentBookings } from "./parentBookings.service";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Event date tests require disposable localhost PostgreSQL");
}

test("event dates are selected per booking even when another event has over 2000 sessions", async () => {
  const owner = await prisma.user.create({ data: { email: `event-date-${randomUUID()}@example.test` } });
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Event date test" } });
  try {
    const makeEvent = (title: string) => prisma.activity.create({ data: {
      ownerUserId: owner.id, businessId: business.id, status: "PUBLISHED", title, shortDesc: "Test",
      type: "EVENT", scheduleMode: "ONE_TIME",
    } });
    const [busy, other, past, empty] = await Promise.all([makeEvent("Busy"), makeEvent("Other"), makeEvent("Past"), makeEvent("Empty")]);
    const requestedAt = new Date("2026-11-06T20:20:00.000Z");
    const next = new Date("2026-12-12T08:00:00.000Z");
    const otherNext = new Date("2026-12-19T08:00:00.000Z");
    const last = new Date("2026-10-17T07:00:00.000Z");
    await prisma.activitySession.createMany({ data: [
      ...Array.from({ length: 2001 }, (_, i) => ({ activityId: busy.id, startsAt: new Date(Date.UTC(2026, 9, 1) + i * 60_000) })),
      { activityId: busy.id, startsAt: next },
      { activityId: other.id, startsAt: otherNext },
      { activityId: other.id, startsAt: new Date("2026-11-10T00:00:00.000Z"), withdrawnAt: requestedAt },
      { activityId: past.id, startsAt: new Date("2026-10-01T07:00:00.000Z") },
      { activityId: past.id, startsAt: last },
    ] });
    const bookings = await Promise.all([busy, other, past, empty].map((event, index) => prisma.bookingRequest.create({ data: {
      userId: owner.id, businessId: business.id, activityId: event.id, publicationType: "EVENT",
      customerName: "Date test", customerPhone: `+37529111000${index}`, createdAt: requestedAt,
    } })));
    const result = await getParentBookings(owner.id);
    const byId = new Map(result.active.map((booking) => [booking.id, booking.eventDate]));
    assert.deepEqual(bookings.map((booking) => byId.get(booking.id)), [next.toISOString(), otherNext.toISOString(), last.toISOString(), null]);
  } finally {
    await prisma.bookingRequest.deleteMany({ where: { businessId: business.id } });
    await prisma.activity.deleteMany({ where: { businessId: business.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});
