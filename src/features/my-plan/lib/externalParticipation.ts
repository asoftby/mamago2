export type ExternalParticipationKind = "ticket" | "registration";
export type ExternalParticipationState = { kind: ExternalParticipationKind; confirmed: boolean; startsAt: string | null };
export const EXTERNAL_PROMPT_DELAY_MS = 15 * 60_000;

/** Explicit selected start or the only actual session; never a scenario override. */
export function externalOccurrenceKey(date: string, selected: Date | string | null, sessions: Date[]): string | null {
  if (!selected && sessions.length > 1) return null;
  const start = selected ? new Date(selected) : sessions[0];
  if (start && !Number.isFinite(start.getTime())) return null;
  // A selected time is not a unique occurrence if multiple live sessions share it.
  if (selected && sessions.length && sessions.filter(session => session.getTime() === start?.getTime()).length !== 1) return null;
  return `${date}|${start?.toISOString() ?? ""}`;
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

export function projectExternalParticipation(input: {
  kind: ExternalParticipationKind | null; date: string; selected: Date | string | null; sessions: Date[];
  requiresSession?: boolean;
  stored?: { kind: ExternalParticipationKind; occurrenceKey: string; confirmedAt: Date | null } | null;
}): ExternalParticipationState | null {
  const key = externalOccurrenceKey(input.date, input.selected, input.sessions);
  if (!input.kind || !key || (input.requiresSession && input.selected && !input.sessions.length)) return null;
  return { kind: input.kind, confirmed: Boolean(input.stored?.kind === input.kind && input.stored.occurrenceKey === key && input.stored.confirmedAt),
    startsAt: key.split("|")[1] || null };
}

export function externalRequiresSession(scheduleMode: unknown): boolean {
  return scheduleMode === "ONE_TIME" || scheduleMode === "MULTI_DATE" || scheduleMode === "RECURRING";
}
