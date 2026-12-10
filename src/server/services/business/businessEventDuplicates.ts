import type { Prisma } from "@prisma/client";
import { similarEventTitle, exactDuplicateOccurrence } from "@/lib/events/eventDuplicatePolicy";
import { activityStatusesExcludingDeleted } from "@/lib/business/eventListWhere";
import { normalizeEventTitle, normalizeAddress } from "@/server/modules/import/utils/string-normalize";
import { resolveCanonicalActivityBusinessId } from "@/lib/auth/activityAccess";

const select = {
  id: true, title: true, status: true, cityId: true, businessId: true, placeId: true,
  organizerId: true, eventCategoryId: true, scheduleMode: true, nextOccurrenceAt: true,
  place: { select: { ownerBusinessId: true, title: true } },
  venue: { select: { kind: true, placeId: true, title: true, addressLine: true, cityId: true } },
  sessions: { where: { withdrawnAt: null }, select: { startsAt: true }, orderBy: { startsAt: "desc" } },
} satisfies Prisma.ActivitySelect;

type Candidate = Prisma.ActivityGetPayload<{ select: typeof select }>;
type Db = Pick<Prisma.TransactionClient, "activity">;

function scope(businessId: string): Prisma.ActivityWhereInput {
  return { OR: [
    { place: { ownerBusinessId: businessId } },
    { businessId, OR: [{ placeId: null }, { place: { ownerBusinessId: null } }] },
  ] };
}

function locationKey(row: Candidate): string | null {
  if (row.venue?.placeId) return `place:${row.venue.placeId}`;
  if (row.venue) {
    const city = row.venue.cityId ?? row.cityId;
    const address = normalizeAddress(row.venue.addressLine ?? "");
    const title = normalizeEventTitle(row.venue.title ?? "");
    return city && address && title ? `venue:${city}:${address}:${title}` : null;
  }
  return row.placeId ? `place:${row.placeId}` : null;
}

function identity(row: Candidate) {
  return { title: row.title, organizerId: row.organizerId, categoryId: row.eventCategoryId,
    locationKey: locationKey(row), starts: row.sessions.map(s => s.startsAt) };
}

export async function findBusinessEventSuggestions(db: Db, input: { businessId: string; title: string; excludeId?: string }) {
  const words = normalizeEventTitle(input.title).split(" ").filter(w => w.length >= 3).slice(0, 5);
  if (!words.length || input.title.trim() === "Новое событие") return [];
  const rows = await db.activity.findMany({
    where: { type: "EVENT", status: { in: activityStatusesExcludingDeleted() },
      id: { not: input.excludeId ?? "" }, AND: [
        scope(input.businessId),
        { OR: words.flatMap(word => [...new Set([word, word.replace(/ё/g,"е"), word.replace(/е/g,"ё")])].map(w => ({ title: { contains: w, mode: "insensitive" as const } }))) },
      ] },
    select: { ...select, sessions: { ...select.sessions, take: 1 } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 100,
  });
  return rows.map(row => ({ row, score: similarEventTitle(input.title, row.title) }))
    .filter(({ row, score }) => score >= 0.6 && resolveCanonicalActivityBusinessId(row,row.place) === input.businessId)
    .sort((a,b) => b.score-a.score)
    .slice(0, 5).map(({ row }) => ({
      id: row.id, title: row.title, status: row.status,
      lastSessionAt: row.sessions[0]?.startsAt.toISOString() ?? null,
      placeTitle: row.venue?.title ?? row.place?.title ?? null,
    }));
}

export class DuplicateEventScopeError extends Error {}

export class DuplicateEventOccurrenceError extends Error {
  constructor(public readonly eventId: string, public readonly title: string) {
    super(`Событие «${title}» уже содержит этот сеанс. Откройте существующую публикацию и обновите расписание.`);
  }
}

// Call under the same business row lock as the publication transition.
export async function assertNoDuplicateEventOccurrence(db: Db, input: { id: string; businessId: string }) {
  const row = await db.activity.findUnique({ where: { id: input.id }, select });
  if (!row || resolveCanonicalActivityBusinessId(row,row.place) !== input.businessId) throw new DuplicateEventScopeError();
  if (!row.sessions.length) return;
  const candidates = await db.activity.findMany({
    where: { type: "EVENT", id: { not: row.id },
      status: { in: ["PUBLISHED","PENDING_UPDATE","PENDING","SCHEDULED","ARCHIVED"] },
      AND: [scope(input.businessId), { sessions: { some: { withdrawnAt: null, startsAt: { in: row.sessions.map(s=>s.startsAt) } } } }],
    }, select,
  });
  for (const candidate of candidates) {
    if (resolveCanonicalActivityBusinessId(candidate,candidate.place) === input.businessId &&
        exactDuplicateOccurrence(identity(row), identity(candidate))) {
      throw new DuplicateEventOccurrenceError(candidate.id, candidate.title);
    }
  }
}
