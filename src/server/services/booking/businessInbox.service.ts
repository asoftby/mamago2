import { readPackageChangeScope } from "@/lib/birthday/packageChangeScope";
import { resolveBookingServiceEnd } from "@/lib/booking/effectiveServiceEnd";
import "server-only";
import { redactPartyContacts } from "@/server/birthday/partyPrivacy";
import { childrenOutsideEventAge, eventAgeRuleFromActivity, formatParticipantsSummary, parseStoredChildren } from "@/lib/booking/bookingParticipants";
import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  resolveStandardSlotStart, standardResponseDeadline,
} from "@/lib/booking/standardResponseDeadline";
import { scanBusinessInboxPages } from "./businessInboxScan";
import {
  bookingBucket, compareBookingDecisions,
  type BookingBucket,
} from "./bookingBucket";

export type BusinessInboxKind = "all" | "standard" | "party";
export interface BusinessInboxOptions {
  businessId: string;
  bucket?: BookingBucket;
  kind?: BusinessInboxKind;
  limit?: number;
  now?: Date;
  requestId?: string;
}

const INBOX_SELECT = {
  id: true, kind: true, status: true, source: true, partyStage: true,
  createdAt: true, firstResponseAt: true, lastActivityAt: true,
  requestedDate: true, requestedTime: true, responseDueAt: true,
  startsAt: true, endsAt: true, campShiftDateTo: true,
  session: { select: { startsAt: true } },
  offerSession: { select: { startAt: true, endAt: true } },
  offer: { select: { id: true, title: true } },
  activity: { select: { id: true, title: true, agePolicy: true, ageTags: true, ageMinMonths: true, ageMaxMonths: true } },
  place: { select: { id: true, title: true } },
  adultsCount: true, childrenCount: true, participantChildren: true,
  partyOrderItem: { select: {
    id: true, partyOrderId: true,
    partyOrder: { select: { eventDate: true, timeFrom: true, timeTo: true } },
  } },
  partyQuotes: {
    orderBy: { version: "desc" as const },
    take: 1,
    select: { id: true, version: true, status: true, validUntil: true },
  },
} satisfies Prisma.BookingRequestSelect;

type InboxRow = Prisma.BookingRequestGetPayload<{ select: typeof INBOX_SELECT }>;

/** Состав группы для карточки списка: без имён детей, только числа и возраст. */
function participantsForInbox(row: InboxRow) {
  if (row.kind !== "STANDARD" || row.childrenCount < 1) return { participantsSummary: null, participantsAgeMismatch: false };
  const children = parseStoredChildren(row.participantChildren);
  const rule = eventAgeRuleFromActivity(row.activity);
  return {
    participantsSummary: formatParticipantsSummary({ adultsCount: row.adultsCount, childrenCount: row.childrenCount, children }),
    participantsAgeMismatch: childrenOutsideEventAge(children, rule).length > 0,
  };
}

/** Срок ответа: сохранённый responseDueAt, для старых STANDARD-заявок — расчёт по тому же правилу. */
function effectiveResponseDueAt(row: InboxRow): Date | null {
  if (row.responseDueAt || row.kind !== "STANDARD" || row.status !== "NEW") return row.responseDueAt;
  return standardResponseDeadline(row.createdAt, resolveStandardSlotStart({
    sessionStartsAt: row.session?.startsAt, offerSessionStartAt: row.offerSession?.startAt,
    startsAt: row.startsAt, requestedDate: row.requestedDate, requestedTime: row.requestedTime,
  }));
}

function mapDecision(row: InboxRow, now: Date) {
  const date = resolveBookingServiceEnd(row);
  const decision = bookingBucket({
    kind: row.kind, status: row.status, partyStage: row.partyStage,
    createdAt: row.createdAt, firstResponseAt: row.firstResponseAt,
    hasServiceDate: Boolean(date), serviceEndsAt: date,
    responseDueAt: effectiveResponseDueAt(row),
    quoteStatus: row.partyQuotes[0]?.status ?? null,
    quoteValidUntil: row.partyQuotes[0]?.validUntil ?? null,
  }, now);
  return { row, createdAt: row.createdAt, decision, serviceEndsAt: date };
}

export async function getBusinessInbox({
  businessId, bucket = "ACTION_REQUIRED", kind = "all", limit = 100, now = new Date(), requestId,
}: BusinessInboxOptions) {
  // Scan every booking for exact deadline-dependent counts. Only one page and
  // bounded top-K rows are retained; a LIMIT on the initial query would change
  // bucket membership and badge counts for businesses with long histories.
  const focused = requestId ? await prisma.bookingRequest.findFirst({ where: { id: requestId, businessId }, select: { ...INBOX_SELECT, bookingPriceSnapshot: true, customerComment: true } }) : null;
  const result = await scanBusinessInboxPages({
    fetchPage: (cursor?: string) => requestId ? Promise.resolve(!cursor && focused ? [focused] : []) : prisma.bookingRequest.findMany({
      where: { businessId },
      select: INBOX_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    classify: (row: InboxRow) => mapDecision(row, now),
    bucket: focused ? mapDecision(focused, now).decision.bucket : bucket, kind, limit,
  });

  // Read potentially large immutable briefs only for the bounded displayed rows,
  // never for the full historical scan used to classify deadline badges.
  const selectedIds = result.items.filter(({ row }) => row.kind === "PARTY").map(({ row }) => row.id);
  const briefs = focused ? [focused] : selectedIds.length ? await prisma.bookingRequest.findMany({
    where: { businessId, id: { in: selectedIds } }, select: { id: true, bookingPriceSnapshot: true, customerComment: true },
  }) : [];
  // One scoped query: which of the shown party requests already have a chat.
  const threads = selectedIds.length || focused ? await prisma.directThread.findMany({
    where: { businessId, bookingRequestId: { in: focused ? [focused.id] : selectedIds } },
    select: { id: true, bookingRequestId: true },
  }) : [];
  const threadIds = new Map(threads.map(thread => [thread.bookingRequestId, thread.id]));
  const scopes = new Map(briefs.map(row => [row.id, readPackageChangeScope(row.bookingPriceSnapshot)]));
  // Service wishes (allergies etc.) of party requests only, with contacts hidden.
  const wishes = new Map(briefs.map(row => [row.id, redactPartyContacts(row.customerComment)]));
  return {
    items: result.items.map(({ row, decision, serviceEndsAt }) => ({
      id: row.id,
      packageScope: scopes.get(row.id) ?? null,
      partyWishes: row.kind === "PARTY" ? wishes.get(row.id) ?? null : null,
      kind: row.kind,
      status: row.status,
      source: row.source,
      partyStage: row.partyStage,
      directThreadId: threadIds.get(row.id) ?? null,
      createdAt: row.createdAt,
      // No parent PII or contacts in this endpoint; party wishes are redacted above.
      title: row.offer?.title ?? row.activity?.title ?? row.place?.title ?? null,
      offerId: row.offer?.id ?? null,
      ...participantsForInbox(row),
      partyOrderId: row.partyOrderItem?.partyOrderId ?? null,
      requestedDate: row.requestedDate ?? row.partyOrderItem?.partyOrder.eventDate ?? null,
      requestedTime: row.requestedTime ?? row.partyOrderItem?.partyOrder.timeFrom ?? null,
      serviceEndsAt,
      responseDueAt: row.responseDueAt,
      quote: row.partyQuotes[0] ?? null,
      bucket: decision.bucket,
      urgency: decision.urgency,
      nextAction: decision.action,
      deadline: decision.deadline,
    })),
    counts: result.counts,
    totals: result.totals,
    actionGroups: result.actionGroups,
    menuBadge: result.menuBadge,
    housekeepingTotal: result.housekeepingTotal,
    nearestUpcoming: result.nearestUpcoming.map(({ row, serviceEndsAt }) => ({
      id: row.id,
      kind: row.kind,
      title: row.offer?.title ?? row.activity?.title ?? row.place?.title ?? null,
      serviceEndsAt,
    })),
    hasMore: result.hasMore,
  };
}
