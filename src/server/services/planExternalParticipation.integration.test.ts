/** Disposable local PostgreSQL only. Apply migrations before running. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient, type Prisma } from "@prisma/client";
import { resolveExternalOccurrence, projectExternalParticipation } from "@/features/my-plan/lib/externalParticipation";

async function main() {
const url = process.env.DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname) || !new URL(url).pathname.includes("test")) throw new Error("Disposable local test database required");
// One service connection keeps the test session timezone across queries/transactions.
const serviceUrl = new URL(url);
serviceUrl.searchParams.set("connection_limit", "1");
process.env.DATABASE_URL = serviceUrl.toString();
process.env.FAMILY_CORE_READS = "1";
const db = new PrismaClient({ datasourceUrl: url });
const marker = randomUUID();
const userIds: string[] = [];
const activityIds: string[] = [];
const familyIds: string[] = [];
const now = new Date("2099-12-09T10:00:00Z");
const afterDelay = new Date("2099-12-09T10:15:00Z");
const date = "2099-12-10";
const start = new Date("2099-12-10T12:00:00Z");
const { prisma } = await import("@/lib/prisma");
const svc = await import("./planExternalParticipation.service");

async function user(label: string) {
  const u = await db.user.create({ data: { email: `${marker}-${label}@example.test` } });
  userIds.push(u.id);
  return u.id;
}
async function activity(ownerUserId: string, scheduleJson: Prisma.InputJsonObject) {
  const a = await db.activity.create({ data: { ownerUserId, title: "Секретный сеанс", shortDesc: "fixture", type: "EVENT", scheduleMode: "ONE_TIME", ageTags: [], status: "PUBLISHED", scheduleJson } });
  activityIds.push(a.id);
  await db.activitySession.create({ data: { activityId: a.id, startsAt: start } });
  return a.id;
}
async function state(id: string) {
  return (await svc.listExternalParticipationStates([id])).get(id);
}

try {
  await prisma.$executeRaw`SET TIME ZONE 'Europe/Minsk'`;
  const a = await user("a"), b = await user("b"), stranger = await user("stranger");
  const family = await db.family.create({ data: {} }); familyIds.push(family.id);
  await db.familyMembership.createMany({ data: [{ familyId: family.id, userId: a, role: "OWNER" }, { familyId: family.id, userId: b, role: "ADULT" }] });
  const act = await activity(a, { participationMode: "external-link", ticketLink: "https://example.test/tickets" });
  const item = await db.planItem.create({ data: { userId: a, familyId: family.id, visibility: "FAMILY", activityId: act, date } });
  const input = { planItemId: item.id, activityId: act, date, startsAt: start.toISOString(), now };
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: stranger, action: "click" }), false);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "click" }), true);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "click", now: new Date("2099-12-09T10:03:00Z") }), true);
  assert.equal((await state(item.id))?.promptDueAt?.toISOString(), afterDelay.toISOString(), "repeat clicks do not postpone");
  assert.equal((await svc.runExternalParticipationPrompts(new Date(afterDelay.getTime() - 1))).externalParticipationSent, 0);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 0, "cron idempotent");
  const n = (await state(item.id))!.notificationId!;
  const notice = await db.notification.findUniqueOrThrow({ where: { id: n } });
  assert.equal(notice.userId, a, "only clicker receives question");
  assert.equal(notice.title, "Удалось купить билеты?");
  assert.equal(notice.readAt, null);
  assert.equal(await svc.answerExternalParticipation(b, n, "yes", afterDelay), null);
  assert.equal((await svc.answerExternalParticipation(a, n, "no", afterDelay))?.applied, true);
  assert.equal((await state(item.id))?.confirmedAt, null);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 0);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: b, action: "click", now: afterDelay }), true);
  const later = new Date(afterDelay.getTime() + 15 * 60_000);
  assert.equal((await svc.runExternalParticipationPrompts(later)).externalParticipationSent, 1);
  const second = (await state(item.id))!.notificationId!;
  assert.equal((await db.notification.findUniqueOrThrow({ where: { id: second } })).userId, b);
  assert.equal((await svc.answerExternalParticipation(b, second, "yes", later))?.answer, "yes");
  assert.equal((await svc.answerExternalParticipation(b, second, "no", later))?.answer, "yes", "duplicate answer is immutable");
  assert.ok((await db.notification.findUniqueOrThrow({ where: { id: second } })).readAt);
  assert.equal(projectExternalParticipation({ kind: "ticket", activityId: act, date, selected: null, sessions: [start], stored: await state(item.id) })?.confirmed, true);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "click", now: later }), true);
  assert.equal((await svc.runExternalParticipationPrompts(new Date(later.getTime() + 15 * 60_000))).externalParticipationSent, 0, "buy more must not reset confirmation");
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "undo", now: later }), true);
  assert.equal((await state(item.id))?.confirmedAt, null);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "click", now: later }), true);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: b, action: "yes", now: later }), true);
  assert.equal((await svc.runExternalParticipationPrompts(new Date(later.getTime() + 15 * 60_000))).externalParticipationSent, 0, "manual confirmation suppresses prompt");
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "undo", now: later }), true);
  assert.equal(await svc.changeExternalParticipation({ ...input, userId: a, action: "click", now: later }), true);
  const movedAt = new Date(later.getTime() + 15 * 60_000);
  assert.equal((await svc.runExternalParticipationPrompts(movedAt)).externalParticipationSent, 1);
  const staleNotice = (await state(item.id))!.notificationId!;
  await db.planItem.update({ where: { id: item.id }, data: { date: "2099-12-11" } });
  const sweepAt = new Date(movedAt.getTime() + 5 * 60_000);
  assert.equal((await svc.runExternalParticipationPrompts(sweepAt)).externalParticipationClosed, 1, "moved question closes automatically");
  assert.ok((await db.notification.findUniqueOrThrow({ where: { id: staleNotice } })).readAt);
  assert.equal((await svc.answerExternalParticipation(a, staleNotice, "yes", sweepAt))?.answer, "closed");
  assert.equal((await state(item.id))?.confirmedAt, null, "stale notification cannot confirm moved event");
  const selectedItem = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: act, date, startsAt: start } });
  assert.equal(await svc.changeExternalParticipation({ ...input, planItemId: selectedItem.id, userId: a, action: "click", now: later }), true);
  await db.activitySession.updateMany({ where: { activityId: act }, data: { withdrawnAt: later } });
  assert.equal((await svc.runExternalParticipationPrompts(movedAt)).externalParticipationSent, 0, "withdrawn selected session is not prompted");
  await db.activitySession.updateMany({ where: { activityId: act }, data: { withdrawnAt: null } });
  const privateItem = await db.planItem.create({ data: { userId: a, familyId: family.id, visibility: "PRIVATE", activityId: act, date } });
  assert.equal(await svc.changeExternalParticipation({ ...input, planItemId: privateItem.id, userId: b, action: "yes" }), false);
  const reg = await activity(a, { participationMode: "prebook", prebookMethod: "link", prebookUrl: "https://example.test/register" });
  const regItem = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: reg, date } });
  assert.equal(await svc.changeExternalParticipation({ ...input, planItemId: regItem.id, activityId: reg, userId: a, action: "click" }), true);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  const regNotice = (await state(regItem.id))!.notificationId!;
  assert.equal((await db.notification.findUniqueOrThrow({ where: { id: regNotice } })).title, "Удалось записаться?");
  assert.equal((await svc.answerExternalParticipation(a, regNotice, "yes", afterDelay))?.answer, "yes");
  await db.planItem.delete({ where: { id: regItem.id } });
  assert.equal(await state(regItem.id), undefined, "plan deletion cascades state");
  const deleted = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: act, date } });
  assert.equal(await svc.changeExternalParticipation({ ...input, planItemId: deleted.id, userId: a, action: "click" }), true);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  const deletedNotice = (await state(deleted.id))!.notificationId!;
  await db.planItem.delete({ where: { id: deleted.id } });
  assert.equal((await svc.runExternalParticipationPrompts(new Date(afterDelay.getTime() + 300_000))).externalParticipationClosed, 1);
  assert.equal((await svc.answerExternalParticipation(a, deletedNotice, "yes", afterDelay))?.answer, "closed");
  const ending = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: act, date, startsAt: start } });
  assert.equal(await svc.changeExternalParticipation({ ...input, planItemId: ending.id, userId: a, action: "click" }), true);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  const endingNotice = (await state(ending.id))!.notificationId!;
  assert.equal((await svc.runExternalParticipationPrompts(new Date(afterDelay.getTime() + 300_000))).externalParticipationClosed, 0, "live question remains");
  assert.equal((await svc.runExternalParticipationPrompts(start)).externalParticipationClosed, 1, "question closes at start");
  assert.equal((await svc.answerExternalParticipation(a, endingNotice, "yes", start))?.answer, "closed");
  assert.equal(resolveExternalOccurrence({ activityId: act, date, selected: null, sessions: [start, new Date(start.getTime() + 3600000)] }), null);

  // Scenario can reuse the PlanItem row for another event at the same time.
  const replacement = await activity(a, { participationMode: "external-link", ticketLink: "https://example.test/other" });
  const replaced = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: act, date, startsAt: start } });
  const oldInput = { ...input, planItemId: replaced.id, userId: a };
  const projection = (activityId: string, stored: Awaited<ReturnType<typeof state>>) =>
    projectExternalParticipation({ kind: "ticket", activityId, date, selected: start, sessions: [start], requiresSession: true, stored });
  assert.equal(await svc.changeExternalParticipation({ ...oldInput, action: "yes" }), true);
  assert.equal(projection(act, await state(replaced.id))?.confirmed, true);
  await db.planItem.update({ where: { id: replaced.id }, data: { activityId: replacement } });
  assert.equal(projection(replacement, await state(replaced.id))?.confirmed, false, "same date/time cannot transfer a ticket");
  assert.equal(await svc.changeExternalParticipation({ ...oldInput, action: "yes" }), false, "stale card cannot confirm replacement");
  assert.equal(await svc.changeExternalParticipation({ ...oldInput, activityId: replacement, action: "click" }), true);
  await db.planItem.update({ where: { id: replaced.id }, data: { activityId: act } });
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 0, "queued prompt cannot transfer");
  assert.equal(await svc.changeExternalParticipation({ ...oldInput, action: "click" }), true);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  const oldNotice = (await state(replaced.id))!.notificationId!;
  await db.planItem.update({ where: { id: replaced.id }, data: { activityId: replacement } });
  assert.equal((await svc.answerExternalParticipation(a, oldNotice, "yes", afterDelay))?.answer, "closed");
  assert.equal(projection(replacement, await state(replaced.id))?.confirmed, false);
  assert.equal(await svc.changeExternalParticipation({ ...oldInput, activityId: replacement, action: "yes" }), true);
  assert.equal(projection(replacement, await state(replaced.id))?.confirmed, true);
  const atCutoff = { ...oldInput, activityId: replacement, now: start };
  assert.equal(await svc.changeExternalParticipation({ ...atCutoff, action: "undo" }), false);
  assert.equal(await svc.changeExternalParticipation({ ...atCutoff, action: "yes" }), false);
  assert.equal(await svc.changeExternalParticipation({ ...atCutoff, action: "click" }), false);
  assert.equal(projection(replacement, await state(replaced.id))?.confirmed, true, "confirmation remains after start");
  assert.equal(await svc.changeExternalParticipation({ ...atCutoff, now: new Date(start.getTime() - 1), action: "yes" }), true);

  const untimed = await db.planItem.create({ data: { userId: a, familyId: family.id, activityId: replacement, date } });
  const untimedInput = { ...input, planItemId: untimed.id, activityId: replacement, userId: a };
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, action: "click" }), true);
  assert.equal((await svc.runExternalParticipationPrompts(afterDelay)).externalParticipationSent, 1);
  const cancelledNotice = (await state(untimed.id))!.notificationId!;
  await db.activitySession.updateMany({ where: { activityId: replacement }, data: { withdrawnAt: afterDelay } });
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, startsAt: null, action: "click" }), false);
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, startsAt: null, action: "yes" }), false);
  assert.equal(projectExternalParticipation({ kind: "ticket", activityId: replacement, date, selected: null, sessions: [], requiresSession: true, stored: await state(untimed.id) }), null);
  assert.equal((await svc.runExternalParticipationPrompts(new Date(afterDelay.getTime() + 300_000))).externalParticipationClosed, 1);
  assert.equal((await svc.answerExternalParticipation(a, cancelledNotice, "yes", afterDelay))?.answer, "closed");
  assert.equal(projection(replacement, await state(replaced.id))?.confirmed, true, "stored confirmation remains tied to original occurrence");
  await db.activity.update({ where: { id: replacement }, data: { scheduleMode: "ON_DEMAND" } });
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, startsAt: null, action: "yes" }), true, "open-ended activity supports date-only participation");
  assert.equal(projectExternalParticipation({ kind: "ticket", activityId: replacement, date, selected: null, sessions: [], requiresSession: false, stored: await state(untimed.id) })?.confirmed, true);
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, startsAt: null, action: "yes", now: new Date("2099-12-10T20:59:59.999Z") }), true);
  assert.equal(await svc.changeExternalParticipation({ ...untimedInput, startsAt: null, action: "undo", now: new Date("2099-12-10T21:00:00Z") }), false);
  console.log("planExternalParticipation integration: OK");
} finally {
  await db.notification.deleteMany({ where: { userId: { in: userIds } } });
  await db.planItem.deleteMany({ where: { userId: { in: userIds } } });
  await db.activity.deleteMany({ where: { id: { in: activityIds } } });
  await db.familyMembership.deleteMany({ where: { familyId: { in: familyIds } } });
  await db.family.deleteMany({ where: { id: { in: familyIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
  await prisma.$disconnect();
}

}
void main().catch(error => { console.error(error); process.exitCode = 1; });
