import "server-only";

import type { Prisma } from "@prisma/client";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { NOT_CANCELLED, familyReadsEnabled, sharedHistoryFromMembership } from "@/server/family/familyScope";

const PAGE_SIZE = 200;

/** Only the organizer's business controls event sessions, not the venue owner. */
export function sessionChangeScope(businessId: string): Prisma.ActivityWhereInput {
  return { type: "EVENT", businessId };
}

type Db = Pick<Prisma.TransactionClient, "activitySession" | "planItem" | "familyMembership" | "bookingRequest">;

export type EventSessionRecipientPage = {
  userIds: string[];
  /** Active bookings without a reachable account need organizer follow-up. */
  unreachableBookings: number;
  nextCursor: string | null;
};

const emptyPage = (): EventSessionRecipientPage => ({ userIds: [], unreachableBookings: 0, nextCursor: null });

/**
 * Internal read-side primitive for an authorized, explicit occurrence change.
 * Never expose this result to a business/client endpoint. The caller must
 * authorize the operation and lock/validate the occurrence before mutation;
 * dispatch must revalidate current access and deduplicate by operation/user.
 * No contact data, delivery, order updates or inferred transfers here.
 */
export async function listEventSessionChangeRecipients(
  db: Db,
  input: {
    businessId: string;
    activityId: string;
    sessionId: string;
    source: "plan" | "booking";
    afterId?: string;
    familyReads?: boolean;
    createdBefore?: Date;
    /** Internal notice worker only, after validating an immutable operation and session. */
    historicalBookingNotice?: boolean;
  },
): Promise<EventSessionRecipientPage> {
  const session = await db.activitySession.findFirst({
    where: {
      id: input.sessionId, activityId: input.activityId,
      activity: input.historicalBookingNotice && input.source === "booking"
        ? { type: "EVENT", status: { not: "DELETED" } }
        : sessionChangeScope(input.businessId),
    },
    select: { id: true, startsAt: true },
  });
  if (!session) return emptyPage();
  const after = input.afterId ? { id: { gt: input.afterId } } : {};
  const cutoff = input.createdBefore ? { createdAt: { lte: input.createdBefore } } : {};

  if (input.source === "booking") {
    const rows = await db.bookingRequest.findMany({
      where: {
        ...after, ...cutoff, businessId: input.businessId, activityId: input.activityId,
        selectedSessionId: session.id, publicationType: "EVENT", kind: "STANDARD",
        status: { in: ["NEW", "CONFIRMED"] },
      },
      orderBy: { id: "asc" }, take: PAGE_SIZE + 1,
      select: { id: true, user: { select: { id: true, status: true, deletedAt: true } } },
    });
    const page = rows.slice(0, PAGE_SIZE);
    const reachable = page.filter(row => row.user?.status === "ACTIVE" && row.user.deletedAt === null);
    return {
      userIds: [...new Set(reachable.map(row => row.user!.id))],
      unreachableBookings: page.length - reachable.length,
      nextCursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1]!.id : null,
    };
  }

  // A plan has no session FK. If another active session at the exact same
  // instant remains, the saved time is ambiguous: do not infer cancellation.
  const alias = await db.activitySession.findFirst({
    where: {
      id: { not: session.id }, activityId: input.activityId,
      startsAt: session.startsAt, withdrawnAt: null,
    },
    select: { id: true },
  });
  if (alias) return emptyPage();
  const reads = input.familyReads ?? familyReadsEnabled();
  const rows = await db.planItem.findMany({
    where: {
      ...after, ...cutoff, ...NOT_CANCELLED, activityId: input.activityId,
      startsAt: session.startsAt, date: getLocalDateKey(session.startsAt),
      OR: [{ timeType: null }, { timeType: "CONFIRMED" }],
      ...(!reads ? { user: { status: "ACTIVE" as const, deletedAt: null } } : {}),
    },
    orderBy: { id: "asc" }, take: PAGE_SIZE + 1,
    select: { id: true, userId: true, familyId: true, visibility: true, date: true, createdAt: true },
  });
  const page = rows.slice(0, PAGE_SIZE);
  const userIds = new Set<string>();
  if (!reads) {
    for (const row of page) userIds.add(row.userId);
  } else {
    const familyIds = [...new Set(page.flatMap(row => row.familyId ? [row.familyId] : []))];
    const memberships = familyIds.length ? await db.familyMembership.findMany({
      where: {
        familyId: { in: familyIds }, leftAt: null,
        family: { archivedAt: null }, user: { status: "ACTIVE", deletedAt: null },
      },
      select: { familyId: true, userId: true, historyAccess: true, joinedAt: true },
    }) : [];
    const byFamily = new Map<string, typeof memberships>();
    for (const membership of memberships) {
      const bucket = byFamily.get(membership.familyId) ?? [];
      bucket.push(membership);
      byFamily.set(membership.familyId, bucket);
    }
    for (const row of page) {
      // Match the canonical planItemScopeWhere contract: same active family,
      // own item or FAMILY with the shared-history boundary. No owner fallback
      // when the family is missing or the author has left it.
      for (const member of byFamily.get(row.familyId ?? "") ?? []) {
        const from = sharedHistoryFromMembership(member);
        const shared = row.visibility === "FAMILY" &&
          (!from || !row.date || row.date >= getLocalDateKey(from) || row.createdAt >= from);
        if (row.userId === member.userId || shared) userIds.add(member.userId);
      }
    }
  }
  return {
    userIds: [...userIds], unreachableBookings: 0,
    nextCursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1]!.id : null,
  };
}
