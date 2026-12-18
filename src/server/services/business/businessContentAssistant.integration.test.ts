import assert from "node:assert/strict";
import { test } from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { getBusinessContentAssistant } from "./businessContentAssistant.service";
import { recordBusinessContentActivity } from "./businessContentAssistantActivity.service";
import { runBusinessContentAssistantReminders } from "./businessContentAssistantReminder.service";
import { getUnreadCount } from "@/server/services/notification.service";
import { stripHtml } from "@/lib/search/sanitizeSearchText";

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
    for (const description of [
      null, "", " \t\r\n", "\u00a0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
      "<p> </p>", "<div><br/></div>", "<p>&NBSP; &nbsp;</p>", "<!-- comment -->",
      "<SCRIPT type='text/javascript'>x < y</SCRIPT>", "<style>a { color: red }</style>",
      "<script>one</script><script>two</script>", "<scripture>text</scripture>",
      "<script>broken", "<>", "&amp;nbsp;", "&lt;p&gt;", "\u0085", "<p>Минск</p>",
    ]) {
      const [row] = await db.$queryRaw<Array<{ hasDescription: boolean }>>`
        SELECT mamago_assistant_has_description(${description}::text) AS "hasDescription"
      `;
      assert.equal(row.hasDescription, Boolean(description && stripHtml(description)), JSON.stringify(description));
    }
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
    await db.activity.createMany({ data: Array.from({ length: 2048 }, (_, i) => ({
      ...eventData, id: `assistant-${c.business.id}-a-${String(i).padStart(4, "0")}`,
    })) });
    const expiredAt = new Date(now.getTime() - 86400000);
    await db.activity.createMany({ data: Array.from({ length: 1024 }, (_, i) => ({
      ...eventData, id: "assistant-expired-" + c.business.id + "-" + i,
      description: null, scheduleMode: "ONE_TIME", nextOccurrenceAt: expiredAt,
    })) });
    const missingEvent = await db.activity.create({ data: {
      ...eventData, id: `assistant-${c.business.id}-z`, description: "<p>&NBSP; <br /></p>",
    } });
    await db.$executeRaw`ANALYZE "BusinessContentAssistantCandidate"`;
    const started = performance.now();
    const paged = await getBusinessContentAssistant(c.business.id, now);
    const readMs = performance.now() - started;
    type ExplainNode = { "Node Type": string; "Index Name"?: string; "Actual Rows": number; "Shared Hit Blocks"?: number; Plans?: ExplainNode[] };
    const [explain] = await db.$queryRaw<Array<{ "QUERY PLAN": Array<{ Plan: ExplainNode; "Execution Time": number }> }>>`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT "publicationId", "title", "issues" FROM "BusinessContentAssistantCandidate"
      WHERE "businessId" = ${c.business.id} AND kind = 'EVENT' AND "hasIssues" AND "eligibleThrough" >= ${now}
      ORDER BY "eligibleThrough" ASC, "publicationId" ASC LIMIT 31
    `;
    const plan = explain["QUERY PLAN"][0];
    const flatten = (node: ExplainNode): ExplainNode[] => [node, ...(node.Plans ?? []).flatMap(flatten)];
    assert.equal(plan.Plan["Actual Rows"], 1);
    assert.ok(flatten(plan.Plan).some((node) => node["Index Name"] === "BusinessContentAssistantCandidate_lookup_idx"), JSON.stringify(plan));
    assert.ok(!flatten(plan.Plan).some((node) => node["Node Type"] === "Seq Scan"), JSON.stringify(plan));
    console.log("assistant projection benchmark:", JSON.stringify({
      inventory: 3073, twoReadsMs: Math.round(readMs * 100) / 100,
      sqlExecutionMs: plan["Execution Time"], rows: plan.Plan["Actual Rows"], sharedHitBlocks: plan.Plan["Shared Hit Blocks"],
      plan: flatten(plan.Plan).map((node) => node["Node Type"] + (node["Index Name"] ? ": " + node["Index Name"] : "")),
    }));

    assert.deepEqual(paged.recommendations.filter((item) => item.kind === "event").map(({ id, issues }) => ({ id, issues })),
      [{ id: missingEvent.id, issues: ["description"] }]);
    assert.equal(paged.hasMore, false);
    const snapshot = await getBusinessContentAssistant(a.business.id, now);
    assert.deepEqual(snapshot.recommendations.map(({ id }) => id), [a.place.id]);
    assert.deepEqual(snapshot.recommendations[0].issues, ["description"]);
    // Place projection must follow revisions, photos, ownership and transaction rollback.
    const foreignIssues = async () => (await getBusinessContentAssistant(b.business.id, now)).recommendations.find((r) => r.id === b.place.id)?.issues ?? [];
    await db.placeRevision.update({ where: { id: b.revision.id }, data: { description: "Complete draft" } });
    const first = await db.placeRevisionImage.create({ data: { revisionId: b.revision.id, kind: "GALLERY", url: "/first.jpg" } });
    const second = await db.placeRevisionImage.create({ data: { revisionId: b.revision.id, kind: "GALLERY", url: "/second.jpg" } });
    assert.deepEqual(await foreignIssues(), []);
    await Promise.all([
      db.placeRevisionImage.delete({ where: { id: first.id } }),
      db.placeRevisionImage.delete({ where: { id: second.id } }),
    ]);
    assert.deepEqual(await foreignIssues(), ["photos"]);
    await assert.rejects(db.$transaction(async (tx) => {
      await tx.placeRevisionImage.create({ data: { revisionId: b.revision.id, kind: "GALLERY", url: "/rollback.jpg" } });
      const row = await tx.businessContentAssistantCandidate.findUniqueOrThrow({
        where: { kind_publicationId: { kind: "PLACE", publicationId: b.place.id } },
      });
      assert.equal(row.hasIssues, false);
      throw new Error("rollback-test");
    }), /rollback-test/);
    assert.deepEqual(await foreignIssues(), ["photos"]);
    await db.placeRevision.update({ where: { id: b.revision.id }, data: { status: "PENDING" } });
    assert.deepEqual(await foreignIssues(), []);
    await db.placeRevision.update({ where: { id: b.revision.id }, data: { status: "DRAFT" } });
    assert.deepEqual(await foreignIssues(), ["photos"]);
    await db.place.update({ where: { id: b.place.id }, data: { archivedAt: now } });
    assert.deepEqual(await foreignIssues(), []);
    await db.place.update({ where: { id: b.place.id }, data: { archivedAt: null, ownerBusinessId: c.business.id } });
    assert.deepEqual(await foreignIssues(), []);
    assert.deepEqual((await getBusinessContentAssistant(c.business.id, now)).recommendations.find((r) => r.id === b.place.id)?.issues, ["photos"]);
    await db.place.update({ where: { id: b.place.id }, data: { ownerBusinessId: b.business.id } });
    assert.deepEqual(await foreignIssues(), ["photos"]);
    // Session visibility must remain correct with a stale nextOccurrenceAt.
    const timed = await db.activity.create({ data: {
      ...eventData, title: "Session regression", description: null, scheduleMode: "ONE_TIME", nextOccurrenceAt: expiredAt,
    } });
    const timedVisible = async (date = now) => (await getBusinessContentAssistant(c.business.id, date)).recommendations.some((r) => r.id === timed.id);
    assert.equal(await timedVisible(), false);
    const future = new Date(now.getTime() + 86400000);
    const session = await db.activitySession.create({ data: { activityId: timed.id, startsAt: future } });
    assert.equal(await timedVisible(), true);
    assert.equal(await timedVisible(new Date(future.getTime() + 1)), false);
    await db.activitySession.update({ where: { id: session.id }, data: { withdrawnAt: now } });
    assert.equal(await timedVisible(), false);
    await db.activitySession.update({ where: { id: session.id }, data: { withdrawnAt: null } });
    assert.equal(await timedVisible(), true);
    await db.activitySession.delete({ where: { id: session.id } });
    assert.equal(await timedVisible(), false);
    await db.activity.update({ where: { id: timed.id }, data: { nextOccurrenceAt: null, scheduleMode: "ON_DEMAND" } });
    assert.equal(await timedVisible(), true);
    await db.activity.update({ where: { id: timed.id }, data: { status: "PENDING_UPDATE" } });
    assert.equal(await timedVisible(), false);
    await db.activity.delete({ where: { id: timed.id } });
    assert.equal(await db.businessContentAssistantCandidate.count({ where: { kind: "EVENT", publicationId: timed.id } }), 0);
    // Verify that the display limit counts actual recommendations, not complete records.
    const incompleteIds = Array.from({ length: 35 }, (_, i) => "assistant-incomplete-" + c.business.id + "-" + i);
    await db.activity.createMany({ data: incompleteIds.map((id) => ({ ...eventData, id, description: "<p> </p>" })) });
    const limited = await getBusinessContentAssistant(c.business.id, now);
    assert.equal(limited.recommendations.filter((r) => r.kind === "event").length, 30);
    assert.equal(limited.hasMore, true);
    await db.activity.updateMany({ where: { id: { in: incompleteIds }, businessId: c.business.id }, data: { description: "Fixed" } });
    assert.equal((await getBusinessContentAssistant(c.business.id, now)).hasMore, false);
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
