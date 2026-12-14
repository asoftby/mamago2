/**
 * Integration test for BACKLOG-153: updateActivity() (activity.service.ts),
 * reached via PATCH /api/business/activities/[id], must not destroy
 * import-sourced ActivitySession rows — same contract PR #298 already
 * enforces for the main event wizard route
 * (src/app/api/business/events/[id]/route.ts's hasImportedSessions), which
 * never covered this older route.
 *
 * Self-generated fixtures (1 user + 2 activities), cleaned up in a finally
 * block. Exercises the real updateActivity() against the local dev DB.
 *
 * Run: set -a; source .env; set +a; npx tsx src/server/services/activity.service.readonlyImportSessions.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { updateActivity } from "./activity.service";
import { ABWS_PARSER_KEY } from "@/server/modules/import/normalizers/abws-event.normalizer";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Session history tests require disposable localhost PostgreSQL");
}

async function main() {
  const marker = randomUUID();
  const createdUserIds: string[] = [];
  const createdActivityIds: string[] = [];
  const createdBusinessIds: string[] = [];

  async function createUser() {
    const user = await prisma.user.create({
      data: { email: `activity-service-readonly-${marker}@example.invalid` },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    return user.id;
  }

  async function createActivity(ownerUserId: string, title: string) {
    const activity = await prisma.activity.create({
      data: {
        ownerUserId,
        title,
        shortDesc: "test",
        type: "EVENT",
        scheduleMode: "ONE_TIME",
      },
      select: { id: true },
    });
    createdActivityIds.push(activity.id);
    return activity.id;
  }

  try {
    const ownerUserId = await createUser();

    // ── Ordinary activity (no imported sessions) — updateActivity must keep
    // replacing sessions exactly as before this fix (no regression). ──
    const ordinaryActivityId = await createActivity(ownerUserId, `Ordinary ${marker}`);
    await prisma.activitySession.createMany({
      data: [{ activityId: ordinaryActivityId, startsAt: new Date("2026-10-01T10:00:00Z") }],
    });

    const priorOrdinarySession = await prisma.activitySession.findFirstOrThrow({where:{activityId:ordinaryActivityId}});
    const newOrdinaryDates = [new Date("2026-11-01T12:00:00Z"), new Date("2026-11-02T12:00:00Z")];
    const updatedOrdinary = await updateActivity(ordinaryActivityId, { sessions: newOrdinaryDates });

    assert.equal(
      updatedOrdinary.sessions.length,
      2,
      "an ordinary activity's sessions must still be replaced by a PATCH with a new sessions array",
    );
    assert.deepEqual(
      updatedOrdinary.sessions.map((s) => s.startsAt.toISOString()).sort(),
      newOrdinaryDates.map((d) => d.toISOString()).sort(),
      "the new session dates must be exactly what was sent — unchanged behavior for non-imported activities",
    );

    const retained = await prisma.activitySession.findUniqueOrThrow({where:{id:priorOrdinarySession.id}});
    assert.ok(retained.withdrawnAt,"past removed session must be retained as history");
    assert.equal(retained.startsAt.toISOString(),priorOrdinarySession.startsAt.toISOString());

    // A future removed session without any booking still has a stable identity.
    const unbookedFuture = new Date(Date.now() + 7 * 86400_000);
    const futureSession = await prisma.activitySession.create({ data: { activityId: ordinaryActivityId, startsAt: unbookedFuture } });
    await updateActivity(ordinaryActivityId, { sessions: newOrdinaryDates });
    const retiredFuture = await prisma.activitySession.findUniqueOrThrow({ where: { id: futureSession.id } });
    assert.ok(retiredFuture.withdrawnAt, "future unbooked occurrence must survive as withdrawal evidence");
    assert.equal(retiredFuture.startsAt.getTime(), unbookedFuture.getTime());

    // A withdrawn duplicate must never displace the active booked session.
    const business = await prisma.business.create({
      data: { ownerUserId, name: "Synthetic session history" },
    });
    createdBusinessIds.push(business.id);
    const bookedActivityId = await createActivity(ownerUserId, `Booked ${marker}`);
    await prisma.activity.update({ where: { id: bookedActivityId }, data: { businessId: business.id } });
    const future = new Date(Date.now() + 7 * 86400000);
    const moved = new Date(future.getTime() + 3600000);
    const withdrawn = await prisma.activitySession.create({ data: {
      activityId: bookedActivityId, startsAt: future,
      createdAt: new Date(Date.now() - 86400000), withdrawnAt: new Date(),
    } });
    const active = await prisma.activitySession.create({ data: {
      activityId: bookedActivityId, startsAt: future,
      title: "Synthetic screening", buyUrl: "https://example.invalid/tickets",
      priceMinCents: 4000,
    } });
    const booking = await prisma.bookingRequest.create({ data: {
      businessId: business.id, userId: ownerUserId, activityId: bookedActivityId,
      publicationType: "EVENT", selectedSessionId: active.id, startsAt: future,
      status: "CONFIRMED", customerName: "Synthetic client", customerPhone: "+375291112233",
    } });
    for (let repeat = 0; repeat < 2; repeat++) {
      const updated = await updateActivity(bookedActivityId, { sessions: [future, future] });
      assert.deepEqual(updated.sessions.map(s => s.id), [active.id]);
      assert.equal(updated.sessions[0].buyUrl, active.buyUrl);
      assert.equal(updated.sessions[0].title, active.title);
      assert.equal(updated.sessions[0].priceMinCents, active.priceMinCents);
      assert.ok((await prisma.activitySession.findUniqueOrThrow({ where: { id: withdrawn.id } })).withdrawnAt);
      assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } })).selectedSessionId, active.id);
    }
    const movedOnce = await updateActivity(bookedActivityId, { sessions: [moved] });
    const movedTwice = await updateActivity(bookedActivityId, { sessions: [moved] });
    assert.equal(movedOnce.sessions.length, 1);
    assert.deepEqual(movedTwice.sessions.map(s => s.id), movedOnce.sessions.map(s => s.id));
    const retired = await prisma.activitySession.findUniqueOrThrow({ where: { id: active.id } });
    assert.ok(retired.withdrawnAt);
    assert.equal(retired.startsAt.getTime(), future.getTime());
    const preservedBooking = await prisma.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } });
    assert.equal(preservedBooking.selectedSessionId, active.id);
    assert.equal(preservedBooking.startsAt?.getTime(), future.getTime());
    assert.equal(preservedBooking.status, "CONFIRMED");

    // ── Activity with an imported session — updateActivity must leave
    // sessions untouched entirely: no deleteMany, no recreate. ──
    const importedActivityId = await createActivity(ownerUserId, `Imported ${marker}`);
    const importedSession = await prisma.activitySession.create({
      data: {
        activityId: importedActivityId,
        startsAt: new Date("2026-10-05T15:00:00Z"),
        source: ABWS_PARSER_KEY,
        externalId: `ext-${marker}`,
        priceMinCents: 4000,
        buyUrl: "https://saleframe.24afisha.by/?sid=123",
      },
    });

    const attemptedNewDates = [new Date("2026-12-01T09:00:00Z")];
    const updatedImported = await updateActivity(importedActivityId, { sessions: attemptedNewDates });

    assert.equal(
      updatedImported.sessions.length,
      1,
      "an imported session must not be deleted or duplicated by this route",
    );
    assert.equal(
      updatedImported.sessions[0]?.id,
      importedSession.id,
      "the exact same ActivitySession row must survive — not a recreated one with a new id",
    );
    assert.equal(
      updatedImported.sessions[0]?.startsAt.toISOString(),
      importedSession.startsAt.toISOString(),
      "the imported session's startsAt must be untouched by the attempted PATCH",
    );

    const rawImportedSession = await prisma.activitySession.findUniqueOrThrow({
      where: { id: importedSession.id },
    });
    assert.equal(rawImportedSession.source, ABWS_PARSER_KEY, "source must be preserved");
    assert.equal(rawImportedSession.externalId, `ext-${marker}`, "externalId must be preserved");
    assert.equal(rawImportedSession.priceMinCents, 4000, "priceMinCents must be preserved");
    assert.equal(
      rawImportedSession.buyUrl,
      "https://saleframe.24afisha.by/?sid=123",
      "buyUrl must be preserved",
    );
  } finally {
    if (createdBusinessIds.length > 0) {
      await prisma.bookingRequest.deleteMany({ where: { businessId: { in: createdBusinessIds } } });
    }
    if (createdActivityIds.length > 0) {
      await prisma.activitySession.deleteMany({ where: { activityId: { in: createdActivityIds } } });
      await prisma.activity.deleteMany({ where: { id: { in: createdActivityIds } } });
    }
    if (createdBusinessIds.length > 0) {
      await prisma.business.deleteMany({ where: { id: { in: createdBusinessIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  }

  console.log("activity.service readonly-import-sessions integration tests: OK");
}

main().catch((error) => {
  console.error("activity.service readonly-import-sessions integration tests: FAILED", error);
  process.exitCode = 1;
});
