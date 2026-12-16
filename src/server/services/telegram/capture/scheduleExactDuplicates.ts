import type { Prisma, PrismaClient } from "@prisma/client";
import type { CaptureDraft, CaptureEntry } from "./captureDraft.schema";
import { CAPTURE_TARGET_ALL_RULE, CAPTURE_TARGET_CHILD_RULE, CAPTURE_TARGET_ME_RULE } from "./captureReplies";
import { SCHEDULE_REVISION_RULE } from "./schedulePilot";

export type ScheduleTarget = "me" | "all" | "child";
export function scheduleTarget(codes: readonly string[]): ScheduleTarget | null {
  return codes.includes(CAPTURE_TARGET_ME_RULE) ? "me" : codes.includes(CAPTURE_TARGET_ALL_RULE) ? "all" :
    codes.includes(CAPTURE_TARGET_CHILD_RULE) ? "child" : null;
}

/** Keep existing single-event/task and non-pilot semantics. A single activity
 * can be the last remaining training in a resubmitted week. */
export function usesExactScheduleDedupe(draft: CaptureDraft, codes: readonly string[]): boolean {
  return codes.includes(SCHEDULE_REVISION_RULE) && draft.intent === "CREATE" && draft.entries.length > 0 &&
    (draft.entries.length > 1 || draft.entries[0]!.entryType === "ACTIVITY") &&
    draft.entries.every(e => e.entryType !== "TASK" && e.startsAt.value !== null && Number.isFinite(Date.parse(e.startsAt.value)));
}

function normalize(value: string | null): string {
  return (value ?? "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("ru");
}

type Session = {
  entryType: string | null; title: string | null; startsAt: Date | null;
  childId: string | null; assigneeUserId: string | null;
  venuePlaceId: string | null; locationText: string | null;
};
function key(session: Session): string | null {
  const title = normalize(session.title);
  if (!title || !session.startsAt || !session.entryType) return null;
  return JSON.stringify([session.entryType, title, session.startsAt.getTime(), session.childId, session.assigneeUserId,
    session.venuePlaceId ? ["id", session.venuePlaceId] : ["text", normalize(session.locationText)]]);
}
function fromEntry(entry: CaptureEntry, target: ScheduleTarget, userId: string): Session {
  return {
    entryType: entry.entryType, title: entry.title.value, startsAt: entry.startsAt.value ? new Date(entry.startsAt.value) : null,
    childId: target === "child" ? entry.child.childId : null,
    assigneeUserId: target === "me" ? userId : null,
    venuePlaceId: entry.location.placeId, locationText: entry.location.value,
  };
}

/** A read-only preview, repeated under the family transaction lock on confirm.
 * Never suppress on fuzzy matches, a different participant, or an unknown vs
 * known venue. A cancelled or private item is not an existing shared session.
 * Existing items are never modified, including their notes/requirements. */
export async function findExactScheduleDuplicates(
  db: Pick<PrismaClient, "planItem">,
  scope: Prisma.PlanItemWhereInput,
  entries: readonly CaptureEntry[],
  target: ScheduleTarget,
  userId: string,
): Promise<Set<number>> {
  if (target === "child" && entries.some(e => !e.child.childId)) return new Set();
  const proposed = entries.map(e => fromEntry(e, target, userId));
  const instants = [...new Set(proposed.flatMap(s => s.startsAt ? [s.startsAt.getTime()] : []))].map(ms => new Date(ms));
  if (instants.length === 0) return new Set();
  const rows = await db.planItem.findMany({
    where: { AND: [scope, { visibility: "FAMILY", status: "CONFIRMED", cancelledAt: null, startsAt: { in: instants } }] },
    select: { entryType: true, title: true, startsAt: true, childId: true, assigneeUserId: true, venuePlaceId: true, locationText: true },
  });
  const seen = new Set(rows.map(key).filter((k): k is string => k !== null));
  const duplicates = new Set<number>();
  for (const [index, session] of proposed.entries()) {
    const k = key(session);
    if (!k) continue;
    if (seen.has(k)) duplicates.add(index);
    else seen.add(k);
  }
  return duplicates;
}
