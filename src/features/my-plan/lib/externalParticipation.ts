import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";

export type ExternalParticipationKind = "ticket" | "registration";
export type ExternalParticipationState = { kind: ExternalParticipationKind; activityId: string; confirmed: boolean; startsAt: string | null };
export const EXTERNAL_PROMPT_DELAY_MS = 15 * 60_000;

/** A participation is bound to the activity AND its actual occurrence.
 * Never use a scenario override as an event session. */
export function resolveExternalOccurrence(input: {
  activityId: string | null | undefined;
  date: string;
  selected: Date | string | null;
  sessions: Date[];
  requiresSession?: boolean;
}): { key: string; startsAt: string | null } | null {
  const { activityId, date, selected, sessions, requiresSession } = input;
  if (!activityId || (requiresSession && !sessions.length) || (!selected && sessions.length > 1)) return null;
  const start = selected ? new Date(selected) : sessions[0];
  if (start && (!Number.isFinite(start.getTime()) || getLocalDateKey(start) !== date)) return null;
  // A selected time is not a unique occurrence if multiple live sessions share it.
  if (selected && sessions.length && sessions.filter(session => session.getTime() === start?.getTime()).length !== 1) return null;
  const startsAt = start?.toISOString() ?? null;
  return { key: JSON.stringify([activityId, date, startsAt]), startsAt };
}

export function externalParticipationKind(raw: unknown): ExternalParticipationKind | null {
  if (!raw || typeof raw !== "object") return null;
  const schedule = raw as Record<string, unknown>;
  if (schedule.participationMode === "external-link") return "ticket";
  if (schedule.participationMode === "prebook" && (schedule.prebookMethod === "link" || schedule.prebookMethod === "phone")) return "registration";
  return null;
}

export function externalPromptCopy(kind: ExternalParticipationKind) {
  return kind === "ticket"
    ? { question: "Удалось купить билеты?", yes: "Да, купили", confirmed: "Билеты куплены", needed: "Нужно купить билет", again: "Купить ещё" }
    : { question: "Удалось записаться?", yes: "Да, записались", confirmed: "Вы записаны", needed: "Нужно записаться", again: "Записаться ещё" };
}

/** Same cutoff for server mutations and all plan surfaces. Date-only events
 * remain editable until the end of their local calendar day. */
export function externalParticipationDeadline(date: string, startsAt: string | null): number {
  return startsAt === null
    ? localWallClockToUtc(addDaysLocal(date, 1), "00:00").getTime()
    : Date.parse(startsAt);
}

export function canEditExternalParticipation(date: string, startsAt: string | null, now = new Date()): boolean {
  return date >= getLocalDateKey(now) && externalParticipationDeadline(date, startsAt) > now.getTime();
}

export function externalParticipationLabel(state: ExternalParticipationState, editable: boolean): string {
  const copy = externalPromptCopy(state.kind);
  return state.confirmed ? copy.confirmed : editable ? copy.needed
    : state.kind === "ticket" ? "Билеты не отмечены" : "Запись не отмечена";
}

export function projectExternalParticipation(input: {
  kind: ExternalParticipationKind | null; activityId: string | null | undefined; date: string; selected: Date | string | null; sessions: Date[];
  requiresSession?: boolean;
  stored?: { kind: ExternalParticipationKind; occurrenceKey: string; confirmedAt: Date | null } | null;
}): ExternalParticipationState | null {
  const occurrence = resolveExternalOccurrence(input);
  if (!input.kind || !input.activityId || !occurrence) return null;
  return { kind: input.kind, activityId: input.activityId,
    confirmed: Boolean(input.stored?.kind === input.kind && input.stored.occurrenceKey === occurrence.key && input.stored.confirmedAt),
    startsAt: occurrence.startsAt };
}

export function externalRequiresSession(scheduleMode: unknown): boolean {
  return scheduleMode === "ONE_TIME" || scheduleMode === "MULTI_DATE" || scheduleMode === "RECURRING";
}
