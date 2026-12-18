import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import prisma, { prismaBase } from "@/lib/prisma";
import { excludeWithdrawnPlanOccurrences } from "@/server/notifications/jobs/withdrawn-plan-occurrences";
import { addDaysLocal } from "@/lib/date/localDateKey";
import { deriveEventRequestBookingColumns } from "@/lib/event/eventRequestBookingColumns";
import { replaceActivitySessionsFromScheduleJson } from "@/lib/business/syncEventActivitySessions";
import { createPublicBooking } from "./booking.service";
import { updateBookingStatus } from "./bookingQuery.service";
import { getBusinessBookingDecisionAvailability } from "./bookingDecisionAvailability.service";

const url = process.env.DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("Reoffer PostgreSQL tests require disposable localhost database");
}

test("reoffer creates only one new booking after consent, preserving rejected request", async () => {
  const suffix = randomUUID();
  const owner = await prisma.user.create({ data: { email: `reoffer-owner-${suffix}@example.test` } });
  const customer = await prisma.user.create({ data: { email: `reoffer-customer-${suffix}@example.test` } });
  const business = await prisma.business.create({ data: { ownerUserId: owner.id, name: "Reoffer test" } });
  const scheduleJson: Prisma.InputJsonObject = {
    participationMode: "time-slots",
    timeSlots: { dates: [{ isoDate: addDaysLocal(new Date(), 7), slots: [{ startTime: "13:00", capacity: 1 }] }] },
  };
  const columns = deriveEventRequestBookingColumns({
    participationMode: scheduleJson.participationMode,
    scheduleJson, current: { bookingEnabled: false, bookingMode: null }, hasBusiness: true,
  });
  const activity = await prisma.activity.create({
    data: {
      ownerUserId: owner.id, businessId: business.id, title: "Reoffer event",
      shortDesc: "Integration test", type: "EVENT", scheduleMode: "ONE_TIME",
      scheduleJson, ...columns, status: "DRAFT",
    },
  });

  try {
    await replaceActivitySessionsFromScheduleJson({ prisma, activityId: activity.id, scheduleJson });
    const session = await prisma.activitySession.findFirstOrThrow({
      where: { activityId: activity.id }, select: { id: true },
    });
    await prisma.activity.update({ where: { id: activity.id }, data: { status: "PUBLISHED" } });

    const initial = await createPublicBooking({
      publicationType: "EVENT", publicationId: activity.id, selectedSessionId: session.id,
      customerName: "Reoffer client", customerPhone: "+375291111199", userId: customer.id,
    });
    await updateBookingStatus(initial.bookingId, business.id, "REJECTED", {
      actorId: owner.id, actorRole: "BUSINESS", reason: "Больше нет свободных мест",
    });
    // A rejected booking does not hold capacity. Another NEW request must block
    // sending an invitation until it too releases the single seat.
    const competing = await createPublicBooking({
      publicationType: "EVENT", publicationId: activity.id, selectedSessionId: session.id,
      customerName: "Competing client", customerPhone: "+375291111198",
    });
    const full = await getBusinessBookingDecisionAvailability(
      prisma, initial.bookingId, business.id, new Date(), { reoffer: true },
    );
    assert.equal(full?.canConfirm, false);
    await updateBookingStatus(competing.bookingId, business.id, "REJECTED", {
      actorId: owner.id, actorRole: "BUSINESS", reason: "Освободили место повторно",
    });
    const available = await getBusinessBookingDecisionAvailability(
      prisma, initial.bookingId, business.id, new Date(), { reoffer: true },
    );
    assert.equal(available?.canConfirm, true);
    assert.equal(available?.code, "AVAILABLE");

    const original = await prisma.bookingRequest.findUniqueOrThrow({ where: { id: initial.bookingId } });
    const invitation = await prisma.bookingReoffer.create({
      data: {
        originalBookingId: original.id, businessId: business.id,
        customerUserId: customer.id, activityId: activity.id, invitedById: owner.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    const attempt = () => createPublicBooking({
      reofferId: invitation.id, publicationType: "EVENT", publicationId: activity.id,
      selectedSessionId: original.selectedSessionId, requestedDate: original.requestedDate,
      requestedTime: original.requestedTime, userId: customer.id,
      customerName: original.customerName!, customerPhone: original.customerPhone!,
      adultsCount: original.adultsCount, childrenCount: original.childrenCount,
    });
    await assert.rejects(createPublicBooking({
      reofferId: invitation.id, publicationType: "EVENT", publicationId: activity.id,
      selectedSessionId: original.selectedSessionId, requestedDate: original.requestedDate,
      requestedTime: original.requestedTime, userId: owner.id,
      customerName: original.customerName!, customerPhone: original.customerPhone!,
      adultsCount: original.adultsCount, childrenCount: original.childrenCount,
    }), /недоступно/, "a different user must never redeem customer consent");
    const results = await Promise.allSettled([attempt(), attempt()]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1,
      "row locking must permit only one accepted invitation");
    const after = await prisma.bookingReoffer.findUniqueOrThrow({ where: { id: invitation.id } });
    assert.equal(after.status, "ACCEPTED");
    assert.ok(after.newBookingId);
    assert.notEqual(after.newBookingId, initial.bookingId);
    assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: initial.bookingId } })).status, "REJECTED");
    assert.equal(await prisma.bookingRequest.count({
      where: { activityId: activity.id, status: { in: ["NEW", "CONFIRMED"] } },
    }), 1);
  } finally {
    await prisma.activity.delete({ where: { id: activity.id } }).catch(() => null);
    await prisma.business.delete({ where: { id: business.id } }).catch(() => null);
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, customer.id] } } }).catch(() => null);
  }
});

test("plan notification selection excludes only exact withdrawn occurrences in PostgreSQL", async () => {
  const owner = await prisma.user.create({ data: { email: `withdrawn-reminder-${randomUUID()}@example.test` } });
  const activity = await prisma.activity.create({ data: {
    ownerUserId: owner.id, title: "Reminder fixture", shortDesc: "Fixture", type: "EVENT", scheduleMode: "ONE_TIME",
  } });
  try {
    const startsAt = new Date("2031-01-01T10:00:00.000Z");
    const later = new Date("2031-01-01T11:00:00.000Z");
    await prisma.activitySession.createMany({ data: [
      { activityId: activity.id, startsAt, withdrawnAt: new Date() },
      { activityId: activity.id, startsAt: later, isSaleOpen: false },
    ] });
    const rows = [
      { id: "withdrawn", activityId: activity.id, activity: { type: "EVENT" }, startsAt },
      { id: "sale-closed", activityId: activity.id, activity: { type: "EVENT" }, startsAt: later },
      { id: "unknown", activityId: activity.id, activity: { type: "EVENT" }, startsAt: new Date("2031-01-01T12:00:00.000Z") },
    ];
    assert.deepEqual((await excludeWithdrawnPlanOccurrences(prismaBase, rows)).map(row => row.id), ["sale-closed", "unknown"]);
    await prisma.activitySession.create({ data: { activityId: activity.id, startsAt } });
    assert.deepEqual((await excludeWithdrawnPlanOccurrences(prismaBase, rows)).map(row => row.id), ["withdrawn", "sale-closed", "unknown"]);
  } finally {
    await prisma.activity.delete({ where: { id: activity.id } });
    await prisma.user.delete({ where: { id: owner.id } });
  }
});
