import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { activePlanScopeFor } from "@/server/family/familyAccess";
import { getLocalDateKey, addDaysLocal, localWallClockToUtc } from "@/lib/date/localDateKey";
import { formatHHMM } from "@/lib/formatters/date";
import { isPublicActivityDetailVisible } from "@/server/public/publicContentVisibility";
import { EXTERNAL_PROMPT_DELAY_MS, canEditExternalParticipation, resolveExternalOccurrence, externalParticipationKind, externalPromptCopy, externalRequiresSession, type ExternalParticipationKind } from "@/features/my-plan/lib/externalParticipation";

type StateRow = { planItemId: string; occurrenceKey: string; kind: ExternalParticipationKind; actorUserId: string | null; confirmedAt: Date | null; promptDueAt: Date | null; notificationId: string | null };
type Tx = Prisma.TransactionClient;

// Prisma DateTime columns store UTC in timestamp without time zone.
function utcTimestamp(date: Date | null): Prisma.Sql {
  return Prisma.sql`(${date?.toISOString() ?? null}::timestamptz AT TIME ZONE 'UTC')`;
}

export async function listExternalParticipationStates(ids: string[]) {
  if (!ids.length) return new Map<string, StateRow>();
  const rows = await prisma.$queryRaw<StateRow[]>`SELECT * FROM "PlanExternalParticipation" WHERE "planItemId" IN (${Prisma.join(ids)})`;
  return new Map(rows.map(row => [row.planItemId, row]));
}

async function lockItem(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "PlanItem" WHERE id = ${id} FOR UPDATE`;
}
async function stateFor(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<StateRow[]>`SELECT * FROM "PlanExternalParticipation" WHERE "planItemId" = ${id}`;
  return rows[0] ?? null;
}
async function currentOccurrence(tx: Tx, id: string, scope: Prisma.PlanItemWhereInput, now: Date) {
  const item = await tx.planItem.findFirst({
    where: { AND: [scope, { id }] },
    select: { id: true, date: true, startsAt: true, activityId: true, activity: {
      select: { title: true, type: true, status: true, scheduleMode: true, scheduleJson: true, owner: { select: { business: { select: { operationalStatus: true } } } } },
    } },
  });
  if (!item?.date || !item.activityId || item.activity?.type !== "EVENT" || !isPublicActivityDetailVisible(item.activity) || item.date < getLocalDateKey(now)) return null;
  const kind = externalParticipationKind(item.activity.scheduleJson);
  if (!kind) return null;
  if (item.startsAt && getLocalDateKey(item.startsAt) !== item.date) return null;
  const sessions = await tx.activitySession.findMany({
    where: { activityId: item.activityId, withdrawnAt: null, startsAt: item.startsAt ?? { gte: localWallClockToUtc(item.date, "00:00"), lt: localWallClockToUtc(addDaysLocal(item.date, 1), "00:00") } },
    select: { startsAt: true }, take: 2,
  });
  const occurrence = resolveExternalOccurrence({
    activityId: item.activityId, date: item.date, selected: item.startsAt,
    sessions: sessions.map(s => s.startsAt), requiresSession: externalRequiresSession(item.activity.scheduleMode),
  });
  const start = occurrence?.startsAt ? new Date(occurrence.startsAt) : null;
  if (!occurrence || !canEditExternalParticipation(item.date, occurrence.startsAt, now)) return null;
  return { ...item, date: item.date, title: item.activity.title, kind, occurrenceKey: occurrence.key, start };
}

async function closeNotice(tx: Tx, id: string | null | undefined, kind: ExternalParticipationKind, answer: "yes" | "no" | "closed", now: Date) {
  if (!id) return;
  const notice = await tx.notification.findUnique({ where: { id }, select: { metadata: true, readAt: true } });
  if (!notice) return;
  const meta = notice.metadata && typeof notice.metadata === "object" && !Array.isArray(notice.metadata) ? notice.metadata : {};
  if (meta.answer) return; // duplicate delivery / stale button cannot overwrite a completed response
  await tx.notification.updateMany({ where: { id }, data: { readAt: notice.readAt ?? now, metadata: { ...meta, externalParticipation: kind, answer } } });
}

export async function changeExternalParticipation(input: {
  userId: string; planItemId: string; activityId: string; date: string; startsAt?: string | null;
  action: "click" | "yes" | "undo"; now?: Date;
}) {
  const now = input.now ?? new Date();
  const scope = await activePlanScopeFor(input.userId);
  return prisma.$transaction(async tx => {
    await lockItem(tx, input.planItemId);
    const item = await currentOccurrence(tx, input.planItemId, scope, now);
    if (!item || item.activityId !== input.activityId || item.date !== input.date) return false;
    if (input.startsAt !== undefined && resolveExternalOccurrence({ activityId: input.activityId, date: input.date, selected: input.startsAt, sessions: [] })?.key !== item.occurrenceKey) return false;
    // Manual answers must target the exact occurrence rendered to the user.
    if (input.action !== "click" && input.startsAt === undefined) return false;
    const prev = await stateFor(tx, item.id);
    const same = prev?.occurrenceKey === item.occurrenceKey && prev.kind === item.kind;
    if (input.action === "click" && same && (prev.confirmedAt || prev.promptDueAt)) return true;
    if (input.action === "click" && same && prev.notificationId) {
      const outstanding = await tx.notification.findUnique({ where: { id: prev.notificationId }, select: { archivedAt: true } });
      if (outstanding && !outstanding.archivedAt) return true;
    }
    if (prev?.notificationId) await closeNotice(tx, prev.notificationId, prev.kind, input.action === "yes" && same ? "yes" : "closed", now);
    const confirmedAt = input.action === "yes" ? now : null;
    const promptDueAt = input.action === "click" ? new Date(now.getTime() + EXTERNAL_PROMPT_DELAY_MS) : null;
    await tx.$executeRaw`INSERT INTO "PlanExternalParticipation" ("planItemId","occurrenceKey","kind","actorUserId","confirmedAt","promptDueAt","notificationId")
      VALUES (${item.id},${item.occurrenceKey},${item.kind},${input.userId},${utcTimestamp(confirmedAt)},${utcTimestamp(promptDueAt)},NULL)
      ON CONFLICT ("planItemId") DO UPDATE SET "occurrenceKey"=EXCLUDED."occurrenceKey","kind"=EXCLUDED."kind","actorUserId"=EXCLUDED."actorUserId","confirmedAt"=EXCLUDED."confirmedAt","promptDueAt"=EXCLUDED."promptDueAt","notificationId"=NULL`;
    return true;
  });
}

/** Bounded, rotating review of unanswered questions, including orphaned
 * notices left by physical plan deletion. */
async function closeObsoleteExternalPrompts(now: Date) {
  const cutoff = new Date(now.getTime() - 5 * 60_000);
  const candidates = await prisma.$queryRaw<{ id: string; userId: string; entityId: string; kind: ExternalParticipationKind }[]>`
    SELECT id, "userId", "entityId", metadata->>'externalParticipation' AS kind
    FROM "Notification"
    WHERE type = 'REMINDER' AND "entityType" = 'PLAN_ITEM'
      AND metadata->>'externalParticipation' IN ('ticket', 'registration')
      AND metadata->>'answer' IS NULL
      AND "entityId" IS NOT NULL AND "updatedAt" <= ${utcTimestamp(cutoff)}
    ORDER BY "updatedAt", id LIMIT 100`;
  let closed = 0;
  for (const candidate of candidates) {
    const scope = await activePlanScopeFor(candidate.userId);
    const obsolete = await prisma.$transaction(async tx => {
      await lockItem(tx, candidate.entityId);
      const notice = await tx.notification.findUnique({ where: { id: candidate.id }, select: { metadata: true, archivedAt: true } });
      if (!notice || (notice.metadata as { answer?: unknown } | null)?.answer) return false;
      const row = await stateFor(tx, candidate.entityId);
      const item = !notice.archivedAt && row?.notificationId === candidate.id && row.actorUserId === candidate.userId
        ? await currentOccurrence(tx, candidate.entityId, scope, now) : null;
      if (item && row && row.kind === item.kind && row.occurrenceKey === item.occurrenceKey && !row.confirmedAt) {
        await tx.notification.update({ where: { id: candidate.id }, data: { updatedAt: now } });
        return false;
      }
      if (row?.notificationId === candidate.id) {
        await tx.$executeRaw`UPDATE "PlanExternalParticipation" SET "notificationId"=NULL WHERE "planItemId"=${row.planItemId}`;
      }
      await closeNotice(tx, candidate.id, candidate.kind, "closed", now);
      return true;
    });
    if (obsolete) closed++;
  }
  return closed;
}

/** Existing 5-minute notification job. No background timer or extra service. */
export async function runExternalParticipationPrompts(now = new Date()) {
  const due = await prisma.$queryRaw<StateRow[]>`SELECT * FROM "PlanExternalParticipation" WHERE "promptDueAt" <= ${utcTimestamp(now)} ORDER BY "promptDueAt" LIMIT 100`;
  let sent = 0;
  for (const candidate of due) {
    const scope = candidate.actorUserId ? await activePlanScopeFor(candidate.actorUserId) : null;
    const created = await prisma.$transaction(async tx => {
      await lockItem(tx, candidate.planItemId);
      const row = await stateFor(tx, candidate.planItemId);
      if (!row?.promptDueAt || row.promptDueAt > now || row.confirmedAt || row.notificationId || row.actorUserId !== candidate.actorUserId) return false;
      const item = scope && row.actorUserId ? await currentOccurrence(tx, row.planItemId, scope, now) : null;
      if (!item || item.occurrenceKey !== row.occurrenceKey || item.kind !== row.kind) {
        await tx.$executeRaw`UPDATE "PlanExternalParticipation" SET "promptDueAt"=NULL WHERE "planItemId"=${row.planItemId}`;
        return false;
      }
      const notice = await tx.notification.create({ data: {
        userId: row.actorUserId!, audience: "USER", type: "REMINDER", entityType: "PLAN_ITEM", entityId: item.id,
        title: externalPromptCopy(row.kind).question,
        body: `${item.title} · ${item.date.split("-").reverse().join(".")}${item.start ? " · " + formatHHMM(item.start) : ""}`,
        createdAt: now, updatedAt: now, actionMode: "NONE", metadata: { externalParticipation: row.kind, date: item.date },
      }, select: { id: true } });
      await tx.$executeRaw`UPDATE "PlanExternalParticipation" SET "promptDueAt"=NULL,"notificationId"=${notice.id} WHERE "planItemId"=${row.planItemId}`;
      return true;
    });
    if (created) sent++;
  }
  const closed = await closeObsoleteExternalPrompts(now);
  return { externalParticipationSent: sent, externalParticipationClosed: closed };
}

export async function answerExternalParticipation(userId: string, notificationId: string, answer: "yes" | "no", now = new Date()) {
  const notice = await prisma.notification.findFirst({ where: { id: notificationId, userId, type: "REMINDER", entityType: "PLAN_ITEM" }, select: { entityId: true, metadata: true } });
  const meta = notice?.metadata as { externalParticipation?: unknown; date?: unknown; answer?: unknown } | null;
  if (!notice?.entityId || (meta?.externalParticipation !== "ticket" && meta?.externalParticipation !== "registration")) return null;
  const scope = await activePlanScopeFor(userId);
  return prisma.$transaction(async tx => {
    await lockItem(tx, notice.entityId!);
    const latest = await tx.notification.findUnique({ where: { id: notificationId }, select: { metadata: true } });
    const previousAnswer = (latest?.metadata as { answer?: unknown } | null)?.answer;
    if (previousAnswer === "yes" || previousAnswer === "no" || previousAnswer === "closed") return { applied: previousAnswer !== "closed", date: typeof meta.date === "string" ? meta.date : null, answer: previousAnswer };
    const row = await stateFor(tx, notice.entityId!);
    const item = await currentOccurrence(tx, notice.entityId!, scope, now);
    if (!row || row.notificationId !== notificationId || row.actorUserId !== userId || !item || item.occurrenceKey !== row.occurrenceKey || item.kind !== row.kind) {
      // Never let an old question confirm a different occurrence.
      if (row?.notificationId === notificationId) await tx.$executeRaw`UPDATE "PlanExternalParticipation" SET "notificationId"=NULL WHERE "planItemId"=${row.planItemId}`;
      await closeNotice(tx, notificationId, meta.externalParticipation as ExternalParticipationKind, "closed", now);
      return { applied: false, date: typeof meta.date === "string" ? meta.date : null, answer: "closed" as const };
    }
    await tx.$executeRaw`UPDATE "PlanExternalParticipation" SET "confirmedAt"=${utcTimestamp(answer === "yes" ? now : null)},"notificationId"=NULL WHERE "planItemId"=${item.id}`;
    await closeNotice(tx, notificationId, row.kind, answer, now);
    return { applied: true, date: item.date, answer };
  });
}
