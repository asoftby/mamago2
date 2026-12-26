import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import prisma from "@/lib/prisma";
import { archiveExpiredReadNotifications } from "@/server/notifications/jobs/archive-read-notifications";
import { archiveNotification, countUserArchived, getUnreadCount, getUserArchived, getUserInbox, resolveNotificationActionById } from "./notification.service";

assert.ok(["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "http://invalid").hostname), "Disposable local PostgreSQL required");

test("unread bell is newest first for user/business/admin, read and archive preserve history and booking", async () => {
  const user = await prisma.user.create({ data: { email: "bell-" + randomUUID() + "@example.test" } });
  const foreign = await prisma.user.create({ data: { email: "bell-foreign-" + randomUUID() + "@example.test" } });
  const business = await prisma.business.create({ data: { name: "Synthetic bell business", ownerUserId: user.id } });
  const booking = await prisma.bookingRequest.create({ data: { businessId: business.id, publicationType: "OFFER", customerName: "Synthetic", customerPhone: "+375291112233", status: "NEW" } });
  try {
    for (const audience of ["USER", "BUSINESS", "ADMIN"] as const) {
      const options = { accessibleSurfaces: [audience] };
      const older = await prisma.notification.create({ data: { userId: user.id, audience, type: "SYSTEM_INFO", title: "Old pinned", body: "Synthetic", isPinned: true, createdAt: new Date("2026-01-01") } });
      const latest = await prisma.notification.create({ data: { userId: user.id, audience, type: audience === "BUSINESS" ? "BOOKING_CREATED" : "SYSTEM_INFO", title: "Latest", body: "Synthetic", actionMode: "PAGE", actionUrl: "/business/bookings?bookingId=" + booking.id, createdAt: new Date("2026-02-01") } });
      const feed = () => getUserInbox(user.id, { unreadOnly: true, options });
      assert.deepEqual((await feed()).map((row) => row.id), [latest.id, older.id]);
      assert.equal(await getUnreadCount(user.id, undefined, options), 2);
      await assert.rejects(resolveNotificationActionById(foreign.id, latest.id), /not found/);
      await assert.rejects(archiveNotification(foreign.id, latest.id), /not found/);
      await resolveNotificationActionById(user.id, latest.id);
      assert.deepEqual((await feed()).map((row) => row.id), [older.id]);
      assert.equal(await getUnreadCount(user.id, undefined, options), 1);
      assert.ok((await getUserInbox(user.id, { options })).some((row) => row.id === latest.id));
      await archiveNotification(user.id, latest.id);
      assert.equal(await countUserArchived(user.id, { options }), 1);
      assert.deepEqual((await getUserArchived(user.id, { options })).map((row) => row.id), [latest.id]);
      assert.equal(await prisma.notification.count({ where: { userId: user.id, audience } }), 2);
      assert.equal((await prisma.bookingRequest.findUniqueOrThrow({ where: { id: booking.id } })).status, "NEW");
    }
  } finally {
    await prisma.bookingRequest.deleteMany({ where: { businessId: business.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.deleteMany({ where: { id: { in: [user.id, foreign.id] } } });
    await prisma.$disconnect();
  }
});

test("14-day archive retains unread, recent and action-required rows; preserves history", async () => {
  const user = await prisma.user.create({ data: { email: "retention-" + randomUUID() + "@example.test" } });
  const now = new Date();
  const day = 86400000;
  const old = new Date(now.getTime() - 15 * day);
  const recent = new Date(now.getTime() - 13 * day);
  const boundary = new Date(now.getTime() - 14 * day);
  const make = (data: { createdAt: Date; readAt: Date | null; type?: "SYSTEM" | "SYSTEM_INFO" | "BOOKING_CREATED"; entityId?: string; metadata?: { kind: string } }) =>
    prisma.notification.create({ data: { userId: user.id, audience: "USER", title: "Synthetic retention", body: "Synthetic", type: "SYSTEM_INFO", ...data } });
  try {
    const [expired, unread, fresh, exactBoundary, action, metadataAction, booking] = await Promise.all([
      make({ createdAt: old, readAt: now }),
      make({ createdAt: old, readAt: null }),
      make({ createdAt: recent, readAt: now }),
      make({ createdAt: boundary, readAt: now }),
      make({ createdAt: old, readAt: now, type: "SYSTEM", entityId: "VERIFY_EMAIL" }),
      make({ createdAt: old, readAt: now, type: "SYSTEM", metadata: { kind: "CONNECT_TELEGRAM" } }),
      make({ createdAt: old, readAt: now, type: "BOOKING_CREATED" }),
    ]);
    await archiveExpiredReadNotifications(now);
    await archiveExpiredReadNotifications(now);
    const rows = await prisma.notification.findMany({ where: { userId: user.id } });
    assert.equal(rows.length, 7);
    assert.ok(rows.find((row) => row.id === expired.id)?.archivedAt);
    for (const retained of [unread, fresh, exactBoundary, action, metadataAction, booking]) {
      assert.equal(rows.find((row) => row.id === retained.id)?.archivedAt, null);
    }
    assert.equal(rows.find((row) => row.id === unread.id)?.readAt, null);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});

test("legacy and new reminder actions open the actual plan date and persist read exactly once", async () => {
  const user = await prisma.user.create({ data: { email: "reminder-" + randomUUID() + "@example.test" } });
  try {
    const item = await prisma.planItem.create({ data: { userId: user.id, date: "2026-12-12", title: "Synthetic event" } });
    const create = (data: { type: "REMINDER" | "PLAN_TOMORROW_DIGEST"; entityType: "PLAN_ITEM" | "PLAN_DIGEST"; entityId: string; ctaAction?: string; actionUrl?: string }) =>
      prisma.notification.create({ data: { userId: user.id, audience: "USER", title: "Synthetic reminder", body: "Synthetic", ...data } });
    const legacy = await create({ type: "REMINDER", entityType: "PLAN_ITEM", entityId: item.id, ctaAction: "/me/day/2026-12-11" });
    const modern = await create({ type: "REMINDER", entityType: "PLAN_ITEM", entityId: item.id, actionUrl: "/me/plan?date=2026-12-11&focus=" + item.id });
    const digest = await create({ type: "PLAN_TOMORROW_DIGEST", entityType: "PLAN_DIGEST", entityId: "2026-12-13" });
    const removed = await create({ type: "REMINDER", entityType: "PLAN_ITEM", entityId: "missing-plan-item", ctaAction: "/me/day/2026-12-14" });
    for (const notification of [legacy, modern]) {
      const action = await resolveNotificationActionById(user.id, notification.id);
      assert.equal(action.actionMode, "PAGE");
      assert.equal(action.actionUrl, "/me/plan?date=2026-12-12&focus=" + item.id);
      const firstRead = (await prisma.notification.findUniqueOrThrow({ where: { id: notification.id } })).readAt;
      assert.ok(firstRead);
      await resolveNotificationActionById(user.id, notification.id);
      assert.deepEqual((await prisma.notification.findUniqueOrThrow({ where: { id: notification.id } })).readAt, firstRead);
    }
    assert.equal((await resolveNotificationActionById(user.id, digest.id)).actionUrl, "/me/plan?date=2026-12-13");
    assert.equal((await resolveNotificationActionById(user.id, removed.id)).actionUrl, "/me/plan?date=2026-12-14");
    assert.equal(await getUnreadCount(user.id), 0);
    assert.equal(await prisma.notification.count({ where: { userId: user.id, archivedAt: null } }), 4);
  } finally {
    await prisma.planItem.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});

test("plan reminder for a family adult resolves the shared item through family ACL", async () => {
  const previous = process.env.FAMILY_CORE_READS;
  process.env.FAMILY_CORE_READS = "1";
  const tag = randomUUID();
  const [owner, adult, outsider] = await Promise.all(["owner", "adult", "outsider"].map((label) =>
    prisma.user.create({ data: { email: `bell-family-${label}-${tag}@example.test` } })));
  const family = await prisma.family.create({ data: { name: `bell-family-${tag}` } });
  try {
    const joinedAt = new Date("2026-01-01T00:00:00Z");
    await prisma.familyMembership.createMany({ data: [
      { userId: owner.id, familyId: family.id, role: "OWNER", historyAccess: "ALL", joinedAt },
      { userId: adult.id, familyId: family.id, role: "ADULT", historyAccess: "ALL", joinedAt },
    ] });
    const item = await prisma.planItem.create({ data: {
      userId: owner.id, familyId: family.id, visibility: "FAMILY", date: "2026-12-20",
      source: "MANUAL", entryType: "TASK", title: `bell-family-${tag}`,
    } });
    const remind = (userId: string) => prisma.notification.create({ data: {
      userId, audience: "USER", type: "REMINDER", title: "Synthetic", body: "Synthetic",
      entityType: "PLAN_ITEM", entityId: item.id, actionUrl: "/me/plan?date=2026-12-18",
    } });
    const shared = await resolveNotificationActionById(adult.id, (await remind(adult.id)).id);
    assert.equal(shared.actionUrl, `/me/plan?date=2026-12-20&focus=${item.id}`);
    const foreign = await resolveNotificationActionById(outsider.id, (await remind(outsider.id)).id);
    assert.equal(foreign.actionUrl, "/me/plan?date=2026-12-18");
  } finally {
    if (previous === undefined) delete process.env.FAMILY_CORE_READS; else process.env.FAMILY_CORE_READS = previous;
    await prisma.planItem.deleteMany({ where: { familyId: family.id } });
    await prisma.familyMembership.deleteMany({ where: { familyId: family.id } });
    await prisma.notification.deleteMany({ where: { userId: { in: [owner.id, adult.id, outsider.id] } } });
    await prisma.family.delete({ where: { id: family.id } });
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, adult.id, outsider.id] } } });
    await prisma.$disconnect();
  }
});

test("«Сайт» выключен: уведомление с переключателем не показывается, остальные остаются", async () => {
  const user = await prisma.user.create({ data: { email: "bell-off-" + randomUUID() + "@example.test" } });
  try {
    const make = (type: "REMINDER" | "SYSTEM_INFO", status: "SENT" | "SKIPPED") => prisma.notification.create({ data: {
      userId: user.id, audience: "USER", type, title: type + status, body: "Synthetic",
      deliveries: { create: { userId: user.id, channel: "IN_APP", status } },
    } });
    const shown = await make("REMINDER", "SENT");
    await make("REMINDER", "SKIPPED");
    const fixed = await make("SYSTEM_INFO", "SKIPPED");
    const options = { accessibleSurfaces: ["USER" as const] };
    assert.deepEqual((await getUserInbox(user.id, { options })).map((row) => row.id).sort(), [shown.id, fixed.id].sort());
    assert.equal(await getUnreadCount(user.id, undefined, options), 2);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
