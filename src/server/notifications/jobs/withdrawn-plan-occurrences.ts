import type { PrismaClient } from "@prisma/client";

type Occurrence = { activityId: string; startsAt: Date };
type Session = Occurrence & { withdrawnAt: Date | null };
type PlanOccurrence = {
  activityId: string | null;
  startsAt: Date | null;
  activity: { type: string } | null;
  timeType?: string | null;
};

const BATCH_SIZE = 200;
const key = (activityId: string, startsAt: Date) => JSON.stringify([activityId, startsAt.getTime()]);

function occurrence(item: PlanOccurrence): Occurrence | null {
  if (item.activity?.type !== "EVENT" || !item.activityId || !item.startsAt || item.timeType === "SUGGESTED") return null;
  return { activityId: item.activityId, startsAt: item.startsAt };
}

/**
 * Suppress normal attendance reminders only with positive evidence of withdrawal
 * at the exact saved event instant, and no active session alias at that instant.
 * Absence of a row is not cancellation (legacy/date-only/import cases).
 * Closed sales are not cancellation. Never mutate the plan or booking.
 * Deduplicate before batched indexed lookup, including family fan-out copies.
 */
export async function filterWithdrawnPlanOccurrences<T extends PlanOccurrence>(
  items: T[],
  loadSessions: (pairs: Occurrence[]) => Promise<Session[]>,
): Promise<T[]> {
  const unique = new Map<string, Occurrence>();
  for (const item of items) {
    const pair = occurrence(item);
    if (pair) unique.set(key(pair.activityId, pair.startsAt), pair);
  }
  if (!unique.size) return items;
  const pairs = [...unique.values()];
  const withdrawn = new Set<string>();
  const active = new Set<string>();
  for (let i = 0; i < pairs.length; i += BATCH_SIZE) {
    const sessions = await loadSessions(pairs.slice(i, i + BATCH_SIZE));
    for (const session of sessions) {
      const sessionKey = key(session.activityId, session.startsAt);
      (session.withdrawnAt ? withdrawn : active).add(sessionKey);
    }
  }
  return items.filter(item => {
    const pair = occurrence(item);
    if (!pair) return true;
    const k = key(pair.activityId, pair.startsAt);
    return !withdrawn.has(k) || active.has(k);
  });
}

export function excludeWithdrawnPlanOccurrences<T extends PlanOccurrence>(
  db: Pick<PrismaClient, "activitySession">,
  items: T[],
): Promise<T[]> {
  return filterWithdrawnPlanOccurrences(items, pairs => db.activitySession.findMany({
    where: { OR: pairs },
    select: { activityId: true, startsAt: true, withdrawnAt: true },
  }));
}
