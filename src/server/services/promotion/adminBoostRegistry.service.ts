import "server-only";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getAdminPagination, parseAdminPage } from "@/lib/admin/pagination";
import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import { getBoostablePublishedOfferWhere } from "@/server/services/promotion/boostEligibility";
import { buildPromotionPeriods } from "@/server/services/promotion/boostPerformance.service";
import { utcEventTimestampSql } from "@/server/services/analytics/canonicalAudience";

type SearchParams = Record<string, string | string[] | undefined>;
type Status = "active" | "completed" | "scheduled" | "all";
type Kind = "free" | "paid" | "legacy" | "all";
type Target = "event" | "offer" | "all";
type Period = "7" | "30" | "90" | "all";
function scalar(raw: string | string[] | undefined): string {
  return typeof raw === "string" ? raw.trim() : "";
}
function choice<T extends string>(raw: string, values: readonly T[], fallback: T): T {
  return values.find(value => value === raw) ?? fallback;
}
export function parseBoostRegistryFilters(params: SearchParams) {
  return {
    status: choice<Status>(scalar(params.status), ["active", "completed", "scheduled", "all"], "active"),
    kind: choice<Kind>(scalar(params.kind), ["free", "paid", "legacy", "all"], "all"),
    target: choice<Target>(scalar(params.target), ["event", "offer", "all"], "all"),
    period: choice<Period>(scalar(params.period), ["7", "30", "90", "all"], "all"),
    q: scalar(params.q).slice(0, 100),
    businessId: scalar(params.businessId).slice(0, 100),
    cityId: scalar(params.cityId).slice(0, 100),
    detail: scalar(params.detail).slice(0, 100),
    page: parseAdminPage(scalar(params.page)),
  };
}
type Filters = ReturnType<typeof parseBoostRegistryFilters>;
export function boostIntervalStatus(boost: { startAt: Date; endAt: Date }, now: Date): Exclude<Status, "all"> {
  if (boost.endAt <= now) return "completed";
  if (boost.startAt > now) return "scheduled";
  return "active";
}
// A historical non-free row with no recorded paid purchase is not evidence of payment.
const paidWhere: Prisma.BoostWhereInput = {
  isFreeDaily: false,
  billingTransactionId: { not: null },
  price: { gt: 0 },
};
export function boostRegistryKind(boost: { isFreeDaily: boolean; billingTransactionId: string | null; price: Prisma.Decimal | null }): Exclude<Kind, "all"> {
  if (boost.isFreeDaily) return "free";
  if (boost.billingTransactionId && boost.price?.gt(0)) return "paid";
  return "legacy";
}
export function buildBoostRegistryWhere(filters: Filters, now: Date): Prisma.BoostWhereInput {
  const conditions: Prisma.BoostWhereInput[] = [];
  if (filters.status === "active") conditions.push({ startAt: { lte: now }, endAt: { gt: now } });
  if (filters.status === "completed") conditions.push({ endAt: { lte: now } });
  if (filters.status === "scheduled") conditions.push({ startAt: { gt: now }, endAt: { gt: now } });
  if (filters.kind === "free") conditions.push({ isFreeDaily: true });
  if (filters.kind === "paid") conditions.push(paidWhere);
  if (filters.kind === "legacy") conditions.push({
    isFreeDaily: false,
    OR: [{ billingTransactionId: null }, { price: null }, { price: { lte: 0 } }],
  });
  if (filters.target === "event") conditions.push({ activityId: { not: null }, offerId: null, activity: { type: "EVENT" } });
  if (filters.target === "offer") conditions.push({ offerId: { not: null }, activityId: null });
  if (filters.period !== "all") conditions.push({
    startAt: { gte: new Date(now.getTime() - Number(filters.period) * 86_400_000) },
  });
  if (filters.businessId) conditions.push({ OR: [
    { businessId: filters.businessId },
    { businessId: null, billingTransaction: { billingAccount: { businessId: filters.businessId } } },
  ] });
  if (filters.cityId) conditions.push({
    OR: [
      { activity: { cityId: filters.cityId } },
      { activity: { cityId: null, place: { cityId: filters.cityId } } },
      { offer: { place: { cityId: filters.cityId } } },
      { offer: { cityId: filters.cityId, OR: [{ placeId: null }, { place: { cityId: null } }] } },
    ],
  });
  if (filters.q) {
    const contains = { contains: filters.q, mode: "insensitive" as const };
    conditions.push({ OR: [
      { business: { name: contains } },
      { businessId: null, billingTransaction: { billingAccount: { business: { name: contains } } } },
      { activity: { title: contains } }, { offer: { title: contains } },
    ] });
  }
  return conditions.length ? { AND: conditions } : {};
}
const registrySelect = {
  id: true,
  startAt: true,
  endAt: true,
  isFreeDaily: true,
  billingTransactionId: true,
  price: true,
  businessId: true,
  business: { select: { name: true } },
  // Paid event purchase may store the buyer only on the linked ledger account.
  billingTransaction: { select: {
    id: true, billingAccountId: true, type: true, status: true, currency: true, amount: true,
    occurredAt: true, affectsAdvertisingDeposit: true, referenceType: true, referenceId: true,
    billingAccount: { select: { businessId: true, business: { select: { name: true } } } },
  } },
  activityId: true,
  activity: { select: { title: true, type: true, cityId: true, place: { select: { cityId: true } } } },
  offerId: true,
  offer: { select: { title: true, cityId: true, place: { select: { cityId: true } } } },
} satisfies Prisma.BoostSelect;
type BoostRow = Prisma.BoostGetPayload<{ select: typeof registrySelect }>;
export function registryPublication(row: BoostRow) {
  if (row.activityId && !row.offerId && row.activity?.type === "EVENT") {
    return { type: "EVENT" as const, id: row.activityId, title: row.activity.title, cityId: row.activity.cityId ?? row.activity.place?.cityId ?? null };
  }
  if (row.offerId && !row.activityId && row.offer) {
    return { type: "OFFER" as const, id: row.offerId, title: row.offer.title, cityId: row.offer.place?.cityId ?? row.offer.cityId ?? null };
  }
  return null;
}
type SummaryRow = {
  active: number;
  activeBusinesses: number;
  started: number;
  businesses: number;
  free: number;
  paid: number;
  legacy: number;
};
// Cash-funded purchase cohorts only. Refunds reduce net amounts even after
// confirmation. Keep gross and returns visible without changing the ledger.
async function readRevenue(now: Date) {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  const [totals] = await prisma.$queryRaw<{
    debited: string; returned: string; blocked: string; pending: string; confirmed: string; gross: string;
  }[]>`
    WITH charges AS (
      SELECT -t.amount AS debit, f."blockedAt" IS NOT NULL AS blocked, f."confirmedAt" IS NOT NULL AND f."confirmedAt" <= ${utcEventTimestampSql(now)} AS delivered,
        COALESCE((
          SELECT SUM(r.amount) FROM "BillingTransaction" r
          WHERE r."parentTransactionId" = t.id AND r."billingAccountId" = t."billingAccountId"
            AND r.type = 'REFUND' AND r.status = 'SUCCEEDED' AND r.currency = 'BYN'
            AND r."affectsAdvertisingDeposit" AND r.amount > 0 AND r."occurredAt" <= ${utcEventTimestampSql(now)}
        ), 0) AS returned
      FROM "BoostFulfillment" f JOIN "BillingTransaction" t ON t.id = f."chargeId"
      WHERE f."startAt" BETWEEN ${utcEventTimestampSql(cutoff)} AND ${utcEventTimestampSql(now)}
        AND t.type = 'FEATURE_CHARGE' AND t.status = 'SUCCEEDED' AND t.amount < 0
        AND t."affectsAdvertisingDeposit" AND t.currency = 'BYN' AND t."occurredAt" <= ${utcEventTimestampSql(now)}
        AND t."referenceId" = f."boostId" AND t."referenceType" IN ('EVENT','OFFER')
    )
    SELECT COALESCE(SUM(debit), 0)::text AS debited,
      COALESCE(SUM(returned), 0)::text AS returned,
      COALESCE(SUM(GREATEST(0, debit - returned)) FILTER (WHERE NOT delivered AND NOT blocked), 0)::text AS pending,
      COALESCE(SUM(GREATEST(0, debit - returned)) FILTER (WHERE blocked), 0)::text AS blocked,
      COALESCE(SUM(debit) FILTER (WHERE delivered), 0)::text AS gross,
      COALESCE(SUM(GREATEST(0, debit - returned)) FILTER (WHERE delivered), 0)::text AS confirmed
    FROM charges
  `;
  return totals;
}
async function readSummary(now: Date): Promise<SummaryRow> {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  // One aggregate over the active / recent interval. Amounts are deliberately
  // excluded: this is activation activity, not financial reporting.
  const [summary] = await prisma.$queryRaw<SummaryRow[]>(Prisma.sql`
    SELECT
      COUNT(*) FILTER (WHERE "startAt" <= ${utcEventTimestampSql(now)} AND "endAt" > ${utcEventTimestampSql(now)})::int AS active,
      COUNT(DISTINCT COALESCE(b."businessId", a."businessId")) FILTER (WHERE "startAt" <= ${utcEventTimestampSql(now)} AND "endAt" > ${utcEventTimestampSql(now)})::int AS "activeBusinesses",
      COUNT(*) FILTER (WHERE "startAt" >= ${utcEventTimestampSql(cutoff)})::int AS started,
      COUNT(DISTINCT COALESCE(b."businessId", a."businessId")) FILTER (WHERE "startAt" >= ${utcEventTimestampSql(cutoff)})::int AS businesses,
      COUNT(*) FILTER (WHERE "startAt" >= ${utcEventTimestampSql(cutoff)} AND "isFreeDaily")::int AS free,
      COUNT(*) FILTER (WHERE "startAt" >= ${utcEventTimestampSql(cutoff)} AND NOT "isFreeDaily" AND "billingTransactionId" IS NOT NULL AND price > 0)::int AS paid,
      COUNT(*) FILTER (WHERE "startAt" >= ${utcEventTimestampSql(cutoff)} AND NOT "isFreeDaily" AND ("billingTransactionId" IS NULL OR price IS NULL OR price <= 0))::int AS legacy
    FROM "Boost" b
    LEFT JOIN "BillingTransaction" t ON t.id = b."billingTransactionId"
    LEFT JOIN "BillingAccount" a ON a.id = t."billingAccountId"
    WHERE "startAt" <= ${utcEventTimestampSql(now)} AND ("startAt" >= ${utcEventTimestampSql(cutoff)} OR "endAt" > ${utcEventTimestampSql(now)})
  `);
  return summary;
}
async function readEligiblePublications(rows: BoostRow[], now: Date) {
  const publications = rows.map(registryPublication).filter(p => p !== null);
  const eventIds = [...new Set(publications.filter(p => p.type === "EVENT").map(p => p.id))];
  const offerIds = [...new Set(publications.filter(p => p.type === "OFFER").map(p => p.id))];
  // Bounded batch queries for this page only. This is eligibility under current
  // rules, not proof of actual impressions or guaranteed ranking.
  const [events, offers] = await Promise.all([
    eventIds.length ? prisma.activity.findMany({
      where: { AND: [{ id: { in: eventIds }, type: "EVENT" }, getPublicListingActivityWhere(now)] },
      select: { id: true },
    }) : [],
    offerIds.length && isDeferredPublicFeatureEnabled("classes") ? prisma.offer.findMany({
      where: { AND: [{ id: { in: offerIds } }, getBoostablePublishedOfferWhere(now)] },
      select: { id: true },
    }) : [],
  ]);
  return { events: new Set(events.map(e => e.id)), offers: new Set(offers.map(o => o.id)) };
}
function boostDebit(row: BoostRow, now: Date) {
  const tx = row.billingTransaction;
  const target = row.activityId && !row.offerId ? "EVENT" : row.offerId && !row.activityId ? "OFFER" : null;
  if (row.isFreeDaily || !tx || !target || tx.referenceType !== target || tx.referenceId !== row.id ||
      (row.businessId && row.businessId !== tx.billingAccount.businessId) ||
      tx.status !== "SUCCEEDED" || tx.type !== "FEATURE_CHARGE" || !tx.affectsAdvertisingDeposit ||
      tx.currency !== "BYN" || !tx.amount.lt(0) || tx.occurredAt > now) return null;
  return { amount: tx.amount.abs().toFixed(2), at: tx.occurredAt };
}
async function readRefunds(row: BoostRow | undefined, now: Date) {
  const tx = row?.billingTransaction;
  if (!row || !tx || !boostDebit(row, now)) return [];
  const refunds = await prisma.billingTransaction.findMany({
    where: {
      parentTransactionId: tx.id, billingAccountId: tx.billingAccountId, type: "REFUND",
      status: "SUCCEEDED", currency: "BYN", affectsAdvertisingDeposit: true,
      amount: { gt: 0 }, occurredAt: { lte: now },
    },
    select: { id: true, occurredAt: true, amount: true },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 20,
  });
  return refunds.map(r => ({ id: r.id, at: r.occurredAt, amount: r.amount.toFixed(2) }));
}
async function readPublicationActivity(row: BoostRow, now: Date) {
  const publication = registryPublication(row);
  const end = now < row.endAt ? now : row.endAt;
  if (!publication || row.startAt >= end) return null;
  const [period] = await buildPromotionPeriods([row], publication.type, publication.id, now);
  return period?.metrics ?? null;
}
export async function getAdminBoostRegistry(role: string | undefined, filters: Filters, now = new Date()) {
  if (role !== "ADMIN") throw new Error("Admin access required");
  const where = buildBoostRegistryWhere(filters, now);
  const [total, summary, revenue] = await Promise.all([
    prisma.boost.count({ where }), readSummary(now), readRevenue(now),
  ]);
  const pagination = getAdminPagination({ page: filters.page, total });
  const rows = total ? await prisma.boost.findMany({
    where,
    select: registrySelect,
    orderBy: [{ startAt: "desc" }, { id: "desc" }],
    skip: pagination.skip,
    take: pagination.take,
  }) : [];
  const selected = rows.find(row => row.id === filters.detail);
  const [eligible, refunds, detail] = await Promise.all([
    readEligiblePublications(rows, now),
    readRefunds(selected, now),
    selected ? readPublicationActivity(selected, now) : null,
  ]);
  return {
    summary,
    revenue,
    pagination,
    rows: rows.map(row => {
      const publication = registryPublication(row);
      const available = publication ? (publication.type === "EVENT" ? eligible.events : eligible.offers).has(publication.id) : null;
      return {
        id: row.id,
        status: boostIntervalStatus(row, now),
        kind: boostRegistryKind(row),
        debit: boostDebit(row, now),
        startAt: row.startAt,
        endAt: row.endAt,
        businessId: row.businessId ?? row.billingTransaction?.billingAccount.businessId ?? null,
        businessName: row.business?.name ?? row.billingTransaction?.billingAccount.business.name ?? null,
        publication,
        available,
      };
    }),
    detail: selected ? { id: selected.id, metrics: detail, refunds } : null,
  };
}
