import { Prisma, type PrismaClient, type TelegramEnvironment } from "@prisma/client";
import { z } from "zod";
import { activePlanScopeFor, familyReadsEnabled } from "@/server/family/familyAccess";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { type PlanOwner } from "@/server/services/planOwner";
import { encodeCallback } from "./callbackCodec";
import { SAVED_SCHEDULE_RULE, SAVED_SCHEDULE_TTL_MS, type SavedScheduleCommand } from "./savedScheduleCommand";
import type { ParsedCallback } from "./telegramUpdateParser";
import { scheduleEntryTitle, scheduleTitleKey, scheduleTitleSelect } from "./scheduleEntryTitle";

const TZ = "Europe/Minsk";
const instant = z.string().datetime();
const Preview = z.strictObject({
  itemId: z.string().min(1),
  version: instant,
  title: z.string(),
  person: z.string().nullable(),
  from: instant,
  end: instant.nullable(),
  to: instant.nullable(),
  newEnd: instant.nullable(),
  kind: z.enum(["move", "cancel"]),
}).refine(p => p.kind === "move" ? p.to !== null : p.to === null && p.newEnd === null);
export type SavedSchedulePreview = z.infer<typeof Preview>;

/** Only standalone timed notes. A venue reference is descriptive, not a catalog booking. */
const standalone = {
  source: { in: ["MANUAL", "TELEGRAM_FORWARD"] },
  status: "CONFIRMED", cancelledAt: null, startsAt: { not: null },
  activityId: null, offerId: null, articleId: null, placeId: null, planPlaceSlug: null,
  routeId: null, planRouteSlug: null, addedByBooking: false,
  bookingRequests: { none: {} }, externalParticipation: { is: null },
  recurrenceSeriesId: null, recurrenceDate: null, scenarioId: null,
  scenarioOverrides: { none: {} }, requirements: { none: {} },
  dueAt: null, arriveAt: null,
} satisfies Prisma.PlanItemWhereInput;

const select = {
  id: true, title: true, date: true, startsAt: true, endsAt: true, updatedAt: true,
  child: { select: { name: true } }, assignee: { select: { displayName: true } },
  reminderEnabled: true, reminderLeadMinutes: true, reminderAt: true,
  familyId: true, visibility: true,
} satisfies Prisma.PlanItemSelect;

type Row = Prisma.PlanItemGetPayload<{ select: typeof select }>;

function timesFor(row: Row, to: Date) {
  if (!row.startsAt || !row.date || getLocalDateKey(row.startsAt, TZ) !== row.date) return null;
  const delta = to.getTime() - row.startsAt.getTime();
  const endsAt = row.endsAt ? new Date(row.endsAt.getTime() + delta) : null;
  const date = getLocalDateKey(to, TZ);
  // Don't infer overnight timing or move an inconsistent legacy note.
  if (row.endsAt && (row.endsAt < row.startsAt || getLocalDateKey(row.endsAt, TZ) !== row.date ||
      !endsAt || getLocalDateKey(endsAt, TZ) !== date)) return null;
  const reminderAt = row.reminderEnabled === true && row.reminderLeadMinutes != null
    ? new Date(to.getTime() - row.reminderLeadMinutes * 60_000)
    : row.reminderAt ? new Date(row.reminderAt.getTime() + delta) : null;
  return { date, startsAt: to, endsAt, reminderAt };
}

export async function prepareSavedScheduleMutation(db: PrismaClient, owner: PlanOwner, command: SavedScheduleCommand, now: Date):
  Promise<{ ok: true; preview: SavedSchedulePreview } | { ok: false; message: string }> {
  if (command.from <= now || (command.kind === "move" && command.to <= now)) {
    return { ok: false, message: "Можно изменить только предстоящую запись и перенести её на будущее время." };
  }
  const scope = await activePlanScopeFor(owner.userId, db);
  const minute = { gte: command.from, lt: new Date(command.from.getTime() + 60_000) };
  // Match the minute displayed in Telegram, including older entries with seconds.
  // Check ambiguity before eligibility; never silently choose one of two visible entries.
  const candidates = await db.planItem.findMany({
    where: { AND: [scope, { status: "CONFIRMED", cancelledAt: null,
      date: getLocalDateKey(command.from, TZ), startsAt: minute }] },
    take: 101, select: { id: true, updatedAt: true, ...scheduleTitleSelect },
  });
  // Use exactly the name shown in the weekly plan, including catalog fallbacks.
  // Never pick a match from an incomplete result set.
  if (candidates.length > 100) return { ok: false, message: "Слишком много записей на это время. Измените нужную в «Моём плане» на сайте." };
  const key = scheduleTitleKey(command.title);
  const matches = candidates.filter(item => scheduleTitleKey(scheduleEntryTitle(item)) === key);
  if (matches.length !== 1) return { ok: false, message: matches.length
    ? "Найдено несколько записей. Измените нужную в «Моём плане» на сайте."
    : "Подходящая запись не найдена. Проверьте точное название, дату и время в «Моём плане»." };
  const row = await db.planItem.findFirst({
    where: { AND: [scope, standalone, { id: matches[0]!.id, updatedAt: matches[0]!.updatedAt, date: getLocalDateKey(command.from, TZ), startsAt: minute }] }, select,
  });
  if (!row?.startsAt || !row.title?.trim()) return { ok: false, message: "Эту запись пока можно изменить только в «Моём плане» на сайте." };
  const times = command.kind === "move" ? timesFor(row, command.to) : null;
  if (command.kind === "move" && !times) return { ok: false, message: "Для этой записи используйте редактирование на сайте." };
  return { ok: true, preview: {
    itemId: row.id, version: row.updatedAt.toISOString(), title: row.title,
    person: row.child?.name ?? row.assignee?.displayName ?? null,
    from: row.startsAt.toISOString(), end: row.endsAt?.toISOString() ?? null,
    kind: command.kind, to: times?.startsAt.toISOString() ?? null, newEnd: times?.endsAt?.toISOString() ?? null,
  } };
}

const clock = new Intl.DateTimeFormat("ru-BY", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function interval(start: string, end: string | null): string {
  return clock.format(new Date(start)) + (end ? " — " + clock.format(new Date(end)) : "");
}
const oneLine = (s: string) => s.replace(/[\r\n\t]/gu, " ").slice(0, 200);
export function renderSavedSchedulePreview(id: string, revision: number, draft: unknown) {
  const parsed = Preview.safeParse(draft);
  if (!parsed.success) return null;
  const p = parsed.data;
  return {
    parseMode: undefined,
    text: [p.kind === "move" ? "Перенести запись?" : "Отменить запись в плане?", oneLine(p.title),
      ...(p.person ? [oneLine(p.person)] : []),
      "Было: " + interval(p.from, p.end),
      ...(p.to ? ["Будет: " + interval(p.to, p.newEnd)] : ["Запись будет отмечена отменённой."]),
      "Подтвердите в течение 10 минут."].join("\n"),
    replyMarkup: { inline_keyboard: [[
      { text: p.kind === "move" ? "Перенести" : "Отменить запись", callback_data: encodeCallback({ kind: "inbox", action: "sm", inboxItemId: id, revision }) },
      { text: "Не менять", callback_data: encodeCallback({ kind: "inbox", action: "sx", inboxItemId: id, revision }) },
    ]] },
  };
}

type Result =
  | { status: "moved"; itemId: string; familyId: string | null; visibility: "PRIVATE" | "FAMILY" }
  | { status: "cancelled" | "discarded" | "stale" };

export async function finishSavedScheduleMutation(db: PrismaClient, owner: PlanOwner, environment: TelegramEnvironment,
  callback: ParsedCallback, inboxItemId: string, revision: number | undefined, apply: boolean, now = new Date()): Promise<Result> {
  if (callback.chatId == null || callback.chatId <= 0 || callback.fromUserId !== callback.chatId ||
      callback.messageId == null || callback.messageId <= 0 || !Number.isSafeInteger(revision) || !revision || revision < 1) return { status: "stale" };
  const chatId = String(callback.chatId);
  return db.$transaction<Result>(async tx => {
    const connection = await tx.telegramConnection.findFirst({
      where: { userId: owner.userId, environment, telegramChatId: chatId, telegramUserId: chatId, isActive: true },
      select: { id: true },
    });
    if (!connection) return { status: "stale" };
    const where = {
      id: inboxItemId, userId: owner.userId, environment, telegramChatId: BigInt(chatId),
      cardMessageId: callback.messageId, status: "DRAFT_READY" as const, draftVersion: revision,
      ruleCodes: { has: SAVED_SCHEDULE_RULE }, purgeAfter: { gt: now },
      processedAt: { gte: new Date(now.getTime() - SAVED_SCHEDULE_TTL_MS), lte: now },
    };
    const item = await tx.inboxItem.findFirst({ where, select: { draft: true, matchedPlanItemId: true } });
    if (!item) return { status: "stale" };
    const parsed = Preview.safeParse(item.draft);
    if (!parsed.success || parsed.data.itemId !== item.matchedPlanItemId) return { status: "stale" };
    const p = parsed.data;
    const claim = await tx.inboxItem.updateMany({ where, data: {
      status: apply ? "CONFIRMED" : "DISCARDED", draft: Prisma.DbNull, awaitingEditUntil: null,
    } });
    if (claim.count !== 1) return { status: "stale" };
    await tx.inboxItemPart.updateMany({ where: { inboxItemId }, data: { text: null } });
    if (!apply) return { status: "discarded" };
    const stale = async (): Promise<Result> => {
      await tx.inboxItem.update({ where: { id: inboxItemId }, data: { status: "DISCARDED" } });
      return { status: "stale" };
    };
    // Read ACL again inside the same transaction. The membership relation also
    // remains in the final update predicate, so a departed member cannot edit.
    const scope = await activePlanScopeFor(owner.userId, tx);
    const guard: Prisma.PlanItemWhereInput = { AND: [scope, standalone, {
      id: p.itemId, updatedAt: new Date(p.version), startsAt: { equals: new Date(p.from), gt: now },
      ...(familyReadsEnabled() ? { family: { is: { memberships: { some: { userId: owner.userId, leftAt: null } } } } } : {}),
    }] };
    const row = await tx.planItem.findFirst({ where: guard, select });
    if (!row) return stale();
    const updatedAt = new Date(Math.max(now.getTime(), row.updatedAt.getTime() + 1));
    if (p.kind === "cancel") {
      const updated = await tx.planItem.updateMany({ where: guard, data: {
        status: "CANCELLED", cancelledAt: now, reminderAt: null, updatedAt,
      } });
      return updated.count === 1 ? { status: "cancelled" } : stale();
    }
    const to = p.to ? new Date(p.to) : null;
    const times = to && to > now ? timesFor(row, to) : null;
    if (!times || times.endsAt?.toISOString() !== (p.newEnd ?? undefined)) return stale();
    const updated = await tx.planItem.updateMany({ where: guard, data: { ...times, updatedAt } });
    return updated.count === 1
      ? { status: "moved", itemId: row.id, familyId: row.familyId, visibility: row.visibility }
      : stale();
  });
}
