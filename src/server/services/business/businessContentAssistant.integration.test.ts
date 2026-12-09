import assert from "node:assert/strict";
import { test } from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { getBusinessContentAssistant } from "./businessContentAssistant.service";
import { recordBusinessContentActivity } from "./businessContentAssistantActivity.service";
import { runBusinessContentAssistantReminders } from "./businessContentAssistantReminder.service";
import { getUnreadCount } from "@/server/services/notification.service";

// Explicitly require the isolated gate database; all network calls are mocked.
test("assistant: published hours, business isolation, partner edits, concurrent scheduler and channel opt-out", async () => {
  assert.equal(process.env.BUSINESS_ASSISTANT_TEST_ISOLATED, "1");
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(["/gate", "/seo_redirect_test"].includes(url.pathname), "isolated test database required");
  const env = {
    APP_ENV: "local",
    BUSINESS_CONTENT_ASSISTANT_TELEGRAM_ENABLED: "true",
    TELEGRAM_BUSINESS_DELIVERY_ENABLED: "true",
    TELEGRAM_BUSINESS_BOT_TOKEN_DEV: "test-assistant-token",
    TELEGRAM_BUSINESS_BOT_USERNAME_DEV: "assistant_test_bot",
    TELEGRAM_BUSINESS_WEBHOOK_SECRET_DEV: "test-secret",
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  const oldFetch = globalThis.fetch;
  const messages: Array<{ chat_id: string; text: string; reply_markup?: { inline_keyboard: Array<Array<{ url?: string }>> } }> = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://api.telegram.org/bottest-assistant-token/sendMessage");
    messages.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  };
  const users: string[] = [];
  const businesses: string[] = [];
  const now = new Date("2026-12-09T08:00:00Z");
  const previous = new Date("2026-12-05T08:00:00Z");
  async function fixture(label: string, telegram: boolean, inApp: boolean) {
    const owner = await db.user.create({ data: { email: `assistant-${label}-${Date.now()}@example.invalid` } });
    users.push(owner.id);
    const business = await db.business.create({ data: { name: label, ownerUserId: owner.id, verificationStatus: "APPROVED" } });
    businesses.push(business.id);
    await db.businessMember.create({ data: { businessId: business.id, userId: owner.id, role: "OWNER", isActive: true } });
    await db.businessTelegramConnection.create({ data: { businessId: business.id, userId: owner.id, environment: "DEV", botUsername: "assistant_test_bot", telegramUserId: label, telegramChatId: label } });
    await db.userNotificationPreference.create({ data: { userId: owner.id, audience: "BUSINESS", notificationType: "BUSINESS_CONTENT_ASSISTANT", telegramEnabled: telegram, inAppEnabled: inApp, emailEnabled: false } });
    await db.businessContentAssistantState.create({ data: { businessId: business.id, activityCheckedAt: previous, nextCheckAt: now, sentCount: 0 } });
    const hours = await db.openingHours.create({ data: { mode: "ALWAYS_OPEN" } });
    const place = await db.place.create({ data: { title: label, shortDesc: "", description: null, ownerBusinessId: business.id, createdByUserId: owner.id, status: "PUBLISHED", openingHoursId: hours.id, agePolicy: "UNRESTRICTED", phone: "+375291234567", ageTags: [], activityTypes: [], visitFormats: [] } });
    const revision = await db.placeRevision.create({ data: { placeId: place.id, status: "DRAFT", agePolicy: "UNRESTRICTED", ageTags: [], activityTypes: [], visitFormats: [], phone: "+375291234567" } });
    return { owner, business, place, hours, revision };
  }
  try {
    const a = await fixture("own-chat", true, false);
    const b = await fixture("foreign-chat", false, true);
    const c = await fixture("active-chat", true, true);
    // Codex P2: otherwise complete publications with whitespace-only HTML
    // must reach the same validator used by the dashboard and cron.
    await db.place.update({ where: { id: a.place.id }, data: { description: "Published description" } });
    await db.placeRevision.update({ where: { id: a.revision.id }, data: { description: "<p> </p>" } });
    await db.placeRevisionImage.create({ data: { revisionId: a.revision.id, kind: "GALLERY", url: "/test.jpg" } });
    const eventData = {
      ownerUserId: c.owner.id, businessId: c.business.id, title: "Complete event",
      shortDesc: "Summary", description: "<p>Valid text</p>", coverImageUrl: "/test.jpg",
      agePolicy: "UNRESTRICTED" as const, ageTags: [], status: "PUBLISHED" as const,
      type: "EVENT" as const, scheduleMode: "ALWAYS" as const,
    };
    await db.activity.createMany({ data: Array.from({ length: 65 }, (_, i) => ({
      ...eventData, id: `assistant-${c.business.id}-a-${String(i).padStart(3, "0")}`,
    })) });
    const missingEvent = await db.activity.create({ data: {
      ...eventData, id: `assistant-${c.business.id}-z`, description: "<p>&NBSP; <br /></p>",
    } });
    const paged = await getBusinessContentAssistant(c.business.id, now);
    assert.deepEqual(paged.recommendations.filter((item) => item.kind === "event").map(({ id, issues }) => ({ id, issues })),
      [{ id: missingEvent.id, issues: ["description"] }]);
    assert.equal(paged.hasMore, false);
    const snapshot = await getBusinessContentAssistant(a.business.id, now);
    assert.deepEqual(snapshot.recommendations.map(({ id }) => id), [a.place.id]);
    assert.deepEqual(snapshot.recommendations[0].issues, ["description"]);
    // Staff edits, Google sync, and another business cannot postpone reminders.
    await db.place.update({ where: { id: a.place.id }, data: { googleReviewsSyncedAt: now } });
    await recordBusinessContentActivity({ id: a.owner.id, role: "ADMIN" }, "place", a.place.id, now);
    await recordBusinessContentActivity({ id: b.owner.id, role: "USER" }, "place", a.place.id, now);
    assert.equal((await db.businessContentAssistantState.findUniqueOrThrow({ where: { businessId: a.business.id } })).nextCheckAt.getTime(), now.getTime());
    await recordBusinessContentActivity({ id: c.owner.id, role: "USER" }, "place", c.place.id, now);
    assert.equal((await db.businessContentAssistantState.findUniqueOrThrow({ where: { businessId: c.business.id } })).nextCheckAt.getTime(), now.getTime() + 3 * 86400000);
    // Two workers observe the same due rows, but CAS permits only one send.
    const results = await Promise.all([runBusinessContentAssistantReminders(now), runBusinessContentAssistantReminders(now)]);
    assert.equal(results.reduce((sum, r) => sum + r.errors, 0), 0);
    assert.equal(results.reduce((sum, r) => sum + r.attempted, 0), 1);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].chat_id, "own-chat");
    assert.match(messages[0].text, /Помощник mamaGo/);
    const notices = await db.notification.findMany({ where: { userId: { in: users }, type: "BUSINESS_CONTENT_ASSISTANT" }, include: { deliveries: true } });
    assert.equal(notices.length, 1);
    assert.equal(notices[0].entityId, a.business.id);
    assert.equal(notices[0].deliveries.find((d) => d.channel === "TELEGRAM")?.status, "SENT");
    assert.equal(notices[0].deliveries.find((d) => d.channel === "IN_APP")?.status, "SKIPPED");
    assert.equal(await getUnreadCount(a.owner.id, "business"), 0);
    assert.equal((await db.businessContentAssistantState.findUniqueOrThrow({ where: { businessId: a.business.id } })).nextCheckAt.getTime(), now.getTime() + 7 * 86400000);
  } finally {
    globalThis.fetch = oldFetch;
    for (const [k,v] of Object.entries(oldEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await db.businessTelegramConnection.deleteMany({ where: { businessId: { in: businesses } } });
    await db.activity.deleteMany({ where: { businessId: { in: businesses } } });
    await db.place.deleteMany({ where: { ownerBusinessId: { in: businesses } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
