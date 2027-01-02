import "server-only";

import { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
  ARTICLE_SOURCE, CATALOG_SOURCE, CHANNEL_LABELS, CONTACT_TYPE_LABELS, LOST_REASON_LABELS, SALES_STAGES,
  clientKey, parseContactValue, type ClientListFilter, type ClientRef, type OfferStatus, type SalesStage, type StoredRef,
} from "@/features/sales/model";
import { offerReason, type OfferReason } from "@/features/sales/offer";
import { VERIFICATION_LABELS } from "@/features/work/client360Model";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
import { formatAdminNumber } from "@/lib/admin/formatRu";
import { PRO_PLAN_CODES } from "@/lib/billing/proTerms";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { prismaBase as prisma } from "@/lib/prisma";
import { getPublicPublishedArticleWhere } from "@/server/public/publicContentVisibility";
import { adminPath } from "@/lib/routing/surface";
import type { clientListSchema, duplicateSchema } from "./salesSchemas";

const DAY_MS = 24 * 60 * 60 * 1000;
const TALK_TYPES = ["CALL", "MESSAGE", "MEETING"] as const;
const PAID_PRO = { type: { in: ["SUBSCRIPTION_CHARGE", "SUBSCRIPTION_RENEWAL"] }, status: "SUCCEEDED" } satisfies Prisma.BillingTransactionWhereInput;
const LIST_LIMIT = 50;
const COLUMN_LIMIT = 30;

const SALES = { kind: "SALES", OR: [{ leadId: { not: null } }, { businessId: { not: null } }] } satisfies Prisma.WorkItemWhereInput;
/** An item without a stage has just been started. */
const stageWhere = (stage: SalesStage): Prisma.WorkItemWhereInput =>
  ({ AND: [SALES, stage === "FIRST_CONTACT" ? { OR: [{ salesStage: stage }, { salesStage: null }] } : { salesStage: stage }] });

const DEAL_SELECT = {
  id: true, salesStage: true, potentialAmountBYN: true, nextAction: true, dueAt: true, lostReason: true,
  lead: { select: { id: true, name: true, contactName: true, phoneE164: true, email: true, handle: true } },
  business: { select: { id: true, name: true, phone: true, owner: { select: { displayName: true, phoneE164: true } } } },
} satisfies Prisma.WorkItemSelect;
type DealRow = Prisma.WorkItemGetPayload<{ select: typeof DEAL_SELECT }>;

export type SalesCard = {
  key: string; name: string; contact: string; stage: SalesStage; amount: number | null;
  next: { text: string; at: string } | null; lostReason: string | null;
};

function toCard(row: DealRow): SalesCard {
  const { lead, business } = row;
  const contact = business
    ? [business.owner.displayName, business.phone ?? business.owner.phoneE164]
    : [lead?.contactName, lead?.phoneE164 ?? lead?.email ?? lead?.handle];
  return {
    key: clientKey(business ? { kind: "business", id: business.id } : { kind: "lead", id: lead!.id }),
    name: business?.name ?? lead!.name,
    contact: contact.filter(Boolean).join(", "),
    stage: row.salesStage ?? "FIRST_CONTACT",
    amount: row.potentialAmountBYN?.toNumber() ?? null,
    next: row.dueAt ? { text: row.nextAction ?? "Связаться", at: row.dueAt.toISOString() } : null,
    lostReason: row.lostReason ? LOST_REASON_LABELS[row.lostReason] : null,
  };
}

function minskToday(now: Date) {
  const key = getLocalDateKey(now);
  return { start: localWallClockToUtc(key, "00:00"), end: localWallClockToUtc(addDaysLocal(key, 1), "00:00") };
}

/** Everything due by the end of today: the number on the admin home page. */
export function countSalesDue(now = new Date()) {
  return prisma.workItem.count({ where: { ...SALES, dueAt: { lt: minskToday(now).end } } });
}

export async function loadSalesToday(now = new Date()) {
  const { start, end } = minskToday(now);
  const sections = [
    { title: "Просрочено", where: { dueAt: { lt: start } } },
    { title: "На сегодня", where: { dueAt: { gte: start, lt: end } } },
    { title: "Без следующего шага", where: { dueAt: null, AND: { OR: [{ salesStage: null }, { salesStage: { notIn: ["WON", "LOST"] } }] } } },
    { title: "Дальше", where: { dueAt: { gte: end } } },
  ] satisfies { title: string; where: Prisma.WorkItemWhereInput }[];

  const [lists, ending] = await Promise.all([
    Promise.all(sections.map(async ({ title, where }) => {
      const full = { ...SALES, ...where };
      const [total, rows] = await Promise.all([
        prisma.workItem.count({ where: full }),
        prisma.workItem.findMany({
          where: full, select: DEAL_SELECT, take: LIST_LIMIT, orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        }),
      ]);
      return { title, total, cards: rows.map(toCard) };
    })),
    // PRO that runs out within a week, unless a step with this client is already planned.
    prisma.business.findMany({
      where: {
        operationalStatus: "ACTIVE",
        workItems: { none: { kind: "SALES", dueAt: { not: null } } },
        billingAccount: { subscriptions: {
          some: {
            status: { in: ["ACTIVE", "TRIALING"] }, plan: { code: { in: PRO_PLAN_CODES } },
            currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now, lte: new Date(now.getTime() + 7 * DAY_MS) },
          },
          none: {
            status: { in: ["ACTIVE", "TRIALING"] }, plan: { code: { in: PRO_PLAN_CODES } },
            currentPeriodEnd: { gt: new Date(now.getTime() + 7 * DAY_MS) },
          },
        } },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }], take: LIST_LIMIT,
      select: {
        id: true, name: true,
        billingAccount: { select: { subscriptions: {
          where: { status: { in: ["ACTIVE", "TRIALING"] }, plan: { code: { in: PRO_PLAN_CODES } }, currentPeriodEnd: { gt: now } },
          orderBy: { currentPeriodEnd: "desc" }, take: 1, select: { currentPeriodEnd: true },
        } } },
      },
    }),
  ]);
  return {
    sections: lists.filter((section) => section.total > 0),
    endingPro: ending.map((business) => ({
      key: clientKey({ kind: "business", id: business.id }), name: business.name,
      until: business.billingAccount!.subscriptions[0]!.currentPeriodEnd.toISOString(),
    })),
  };
}
export type SalesToday = Awaited<ReturnType<typeof loadSalesToday>>;

export async function loadSalesFunnel(now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const [groups, lists, [talks], payments] = await Promise.all([
    prisma.workItem.groupBy({ by: ["salesStage"], where: SALES, _count: { _all: true }, _sum: { potentialAmountBYN: true } }),
    Promise.all(SALES_STAGES.map((stage) => prisma.workItem.findMany({
      where: stageWhere(stage), select: DEAL_SELECT, take: COLUMN_LIMIT,
      // Nearest step first; clients without one are at the end of the column.
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }, { id: "asc" }],
    }))),
    prisma.$queryRaw<{ contacts: number; clients: number }[]>`
      SELECT count(*)::int AS "contacts", count(DISTINCT a."workItemId")::int AS "clients"
      FROM "WorkActivity" a JOIN "WorkItem" w ON w."id" = a."workItemId"
      WHERE w."kind" = 'SALES' AND a."type" IN ('CALL', 'MESSAGE', 'MEETING') AND a."occurredAt" >= ${since}`,
    prisma.billingTransaction.count({ where: { ...PAID_PRO, occurredAt: { gte: since } } }),
  ]);
  const columns = SALES_STAGES.map((stage, index) => {
    const own = groups.filter((group) => (group.salesStage ?? "FIRST_CONTACT") === stage);
    return {
      stage, cards: lists[index]!.map(toCard),
      total: own.reduce((sum, group) => sum + group._count._all, 0),
      amount: own.reduce((sum, group) => sum + (group._sum.potentialAmountBYN?.toNumber() ?? 0), 0),
    };
  });
  const expected = columns.filter(({ stage }) => stage !== "WON" && stage !== "LOST").reduce((sum, { amount }) => sum + amount, 0);
  return { columns, stats: { contacts: talks?.contacts ?? 0, clients: talks?.clients ?? 0, payments, expected } };
}
export type SalesFunnel = Awaited<ReturnType<typeof loadSalesFunnel>>;

const PAGE_SIZE = 25;
const like = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
/** «8 029 …», «+375 29 …» and «29 …» must find the same number. */
function phoneDigits(search: string): string | null {
  if (!/^[\d\s()+-]+$/.test(search)) return null;
  const digits = (parseContactValue(search)?.phoneE164 ?? search).replace(/\D/g, "");
  return digits.length >= 4 ? digits : null;
}

export type SalesClientRow = {
  key: string; name: string; contact: string; registered: boolean; proUntil: string | null;
  stage: SalesStage; lastContactAt: string | null;
  status: OfferStatus; reason: OfferReason; article: { id: string; title: string; at: string } | null; remindAt: string | null;
};
type OfferRow = {
  leadId: string | null; businessId: string | null; placeId: string | null; name: string; person: string | null; email: string | null;
  handle: string | null; phone: string | null; phone2: string | null; salesStage: SalesStage | null;
  lastContactAt: Date | null; proUntil: Date | null; dueAt: Date | null; status: OfferStatus;
  articleId: string | null; articleTitle: string | null; articleAt: Date | null; events: number;
};

/** The SQL twin of getPublicPublishedArticleWhere: a letter never links to an article that readers cannot open. */
const publicArticle = Prisma.sql`a."status" = 'PUBLISHED' AND (a."publicationType" = 'BREAKING_NEWS' OR EXISTS (
  SELECT 1 FROM "EventCategory" section WHERE section."id" = a."categoryId" AND section."publicationType" = 'ARTICLE' AND section."isActive" AND section."archivedAt" IS NULL))`;

/**
 * Everyone we can sell to, with the status on the way «letter → own page → PRO»:
 * leads, registered businesses and published places nobody owns or works with yet.
 * The status is computed here and nowhere else.
 */
const offersSource = (now: Date) => Prisma.sql`
  FROM (
    SELECT l."id" AS "leadId", NULL::text AS "businessId", l."placeId", l."name"::text, l."unp"::text, l."contactName"::text AS "person",
      l."email"::text, coalesce(l."handle", nullif(lp."instagramHandle", ''), nullif(lp."instagramUrl", ''))::text AS "handle",
      coalesce(l."phoneE164", nullif(lp."phone", ''))::text AS "phone",
      NULL::text AS "phone2", l."createdAt"
    FROM "CrmLead" l LEFT JOIN "Place" lp ON lp."id" = l."placeId"
    WHERE l."businessId" IS NULL
      -- A client added from an article appears when the article is published, unless someone has talked to them already.
      AND (l."source" IS DISTINCT FROM ${ARTICLE_SOURCE} OR EXISTS (SELECT 1 FROM "WorkItem" started WHERE started."leadId" = l."id")
        OR EXISTS (SELECT 1 FROM "ArticleMention" m JOIN "Article" a ON a."id" = m."articleId"
          WHERE (m."leadId" = l."id" OR m."placeId" = l."placeId") AND m."decision" IN ('PLACE', 'LISTED', 'CLIENT') AND ${publicArticle}))
    UNION ALL
    SELECT NULL, b."id", NULL, b."name", b."unp", u."displayName", u."email", NULL, b."phone", u."phoneE164", b."createdAt"
    FROM "Business" b JOIN "User" u ON u."id" = b."ownerUserId"
    UNION ALL
    SELECT NULL, NULL, p."id", p."title", NULL, NULL, NULL, coalesce(nullif(p."instagramHandle", ''), nullif(p."instagramUrl", '')),
      nullif(p."phone", ''), coalesce(nullif(p."phone2", ''), nullif(p."phone3", '')), p."createdAt"
    FROM "Place" p
    WHERE p."status" = 'PUBLISHED' AND p."archivedAt" IS NULL AND p."ownerBusinessId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "CrmLead" taken WHERE taken."placeId" = p."id")
  ) c
  LEFT JOIN "PlaceSalesState" state ON state."placeId" = c."placeId"
  LEFT JOIN LATERAL (
    SELECT w."id", w."salesStage", w."doNotContact", w."completedAt", w."dueAt" FROM "WorkItem" w
    WHERE w."kind" = 'SALES' AND (w."leadId" = c."leadId" OR w."businessId" = c."businessId")
    ORDER BY w."createdAt", w."id" LIMIT 1
  ) deal ON TRUE
  LEFT JOIN LATERAL (
    SELECT max(a."occurredAt") AS "at" FROM "WorkActivity" a
    WHERE a."workItemId" = deal."id" AND a."type" IN ('CALL', 'MESSAGE', 'MEETING')
  ) talk ON TRUE
  LEFT JOIN LATERAL (
    SELECT max(s."currentPeriodEnd") AS "until"
    FROM "BillingAccount" ba JOIN "Subscription" s ON s."billingAccountId" = ba."id"
      JOIN "Plan" plan ON plan."id" = s."planId"
    WHERE ba."businessId" = c."businessId" AND s."status" IN ('ACTIVE', 'TRIALING')
      AND s."currentPeriodStart" <= ${now} AND s."currentPeriodEnd" > ${now} AND plan."code" IN (${Prisma.join(PRO_PLAN_CODES)})
  ) pro ON TRUE
  LEFT JOIN LATERAL (
    SELECT a."id", a."title", coalesce(a."publishedAt", a."createdAt") AS "at"
    FROM "ArticleMention" m JOIN "Article" a ON a."id" = m."articleId"
    WHERE m."decision" IN ('PLACE', 'LISTED', 'CLIENT') AND ${publicArticle}
      AND (m."placeId" = c."placeId" OR m."leadId" = c."leadId" OR m."businessId" = c."businessId"
        OR m."placeId" IN (SELECT own."id" FROM "Place" own WHERE own."ownerBusinessId" = c."businessId"))
    ORDER BY 3 DESC, a."id" LIMIT 1
  ) article ON TRUE
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS "total" FROM "Activity" e
    WHERE c."placeId" IS NOT NULL AND e."type" = 'EVENT' AND e."status" = 'PUBLISHED'
      AND (e."placeId" = c."placeId" OR e."id" IN (SELECT v."activityId" FROM "EventVenue" v WHERE v."placeId" = c."placeId"))
  ) events ON TRUE
  LEFT JOIN LATERAL (
    -- A place whose lead has been linked to a business already is listed under that business.
    SELECT TRUE AS "pending" FROM "PlaceClaimRequest" pc
    WHERE pc."status" = 'PENDING' AND (pc."placeId" = c."placeId" OR (pc."businessId" = c."businessId" AND EXISTS (
      SELECT 1 FROM "CrmLead" linked WHERE linked."placeId" = pc."placeId" AND linked."businessId" IS NOT NULL)))
    LIMIT 1
  ) claim ON TRUE
  CROSS JOIN LATERAL (SELECT CASE
    WHEN claim."pending" THEN 'claim'
    WHEN pro."until" IS NOT NULL THEN 'pro'
    WHEN deal."doNotContact" OR state."doNotOffer" THEN 'mute'
    -- A newer article is a reason to come back after a refusal, never after «Не беспокоить».
    WHEN deal."salesStage" = 'LOST' AND NOT coalesce(article."at" > deal."completedAt", FALSE) THEN 'lost'
    WHEN c."businessId" IS NOT NULL THEN CASE WHEN deal."salesStage" = 'OFFER_SENT' THEN 'wait' ELSE 'own' END
    WHEN deal."salesStage" IN ('CONTACTED', 'PAYMENT_PENDING', 'WON') THEN 'talk'
    WHEN deal."salesStage" = 'OFFER_SENT' OR (talk."at" IS NOT NULL AND deal."salesStage" IS DISTINCT FROM 'LOST') THEN 'wait'
    WHEN coalesce(c."phone", c."phone2", c."email", c."handle") IS NULL
      AND NOT EXISTS (SELECT 1 FROM "CrmContact" p WHERE p."leadId" = c."leadId") THEN 'nocontact'
    ELSE 'need' END AS "value") status`;

const offerColumns = Prisma.sql`
  c."leadId", c."businessId", c."placeId", c."name", c."person", c."email", c."handle", c."phone", c."phone2",
  deal."salesStage"::text AS "salesStage", deal."dueAt", talk."at" AS "lastContactAt", pro."until" AS "proUntil", status."value" AS "status",
  article."id" AS "articleId", article."title" AS "articleTitle", article."at" AS "articleAt", events."total" AS "events"`;

const rowRef = (row: Pick<OfferRow, "leadId" | "businessId" | "placeId">): ClientRef =>
  row.businessId ? { kind: "business", id: row.businessId } : row.leadId ? { kind: "lead", id: row.leadId } : { kind: "place", id: row.placeId! };

const filterSql = (filter: Exclude<ClientListFilter, "unset">, now: Date): Prisma.Sql => ({
  need: Prisma.sql`status."value" = 'need'`, wait: Prisma.sql`status."value" = 'wait'`, claim: Prisma.sql`status."value" = 'claim'`,
  own: Prisma.sql`c."businessId" IS NOT NULL`, pro: Prisma.sql`pro."until" IS NOT NULL`, all: Prisma.sql`TRUE`,
  // Untouched catalogue places are not clients that went quiet.
  silent: Prisma.sql`((c."leadId" IS NOT NULL OR c."businessId" IS NOT NULL)
    AND (talk."at" IS NULL OR talk."at" < ${new Date(now.getTime() - 30 * DAY_MS)}))`,
})[filter];

/** Mentions of published articles nobody has sorted yet. */
const unsetMentions = (search = "") => ({
  decision: null, article: getPublicPublishedArticleWhere(),
  ...(search ? { OR: [
    { name: { contains: search, mode: "insensitive" } }, { article: { title: { contains: search, mode: "insensitive" } } },
  ] } : {}),
}) satisfies Prisma.ArticleMentionWhereInput;

/** Numbers on the filters, whatever is typed in the search field. */
export async function countSalesFilters(now = new Date()): Promise<Record<ClientListFilter, number>> {
  const filters = ["need", "wait", "claim", "own", "pro", "silent", "all"] as const;
  const [[row], unset] = await Promise.all([
    prisma.$queryRaw<Record<(typeof filters)[number], number>[]>`
      SELECT ${Prisma.join(filters.map((filter) => Prisma.sql`count(*) FILTER (WHERE ${filterSql(filter, now)})::int AS ${Prisma.raw(`"${filter}"`)}`))}
      ${offersSource(now)}`,
    prisma.articleMention.count({ where: unsetMentions() }),
  ]);
  return { ...row!, unset };
}

/** Leads, businesses and catalogue places in one list, filtered and paged by the database. */
export async function listSalesClients(input: z.infer<typeof clientListSchema>, now = new Date()) {
  const base = { search: input.search, filter: input.filter, page: input.page };
  if (input.filter === "unset") {
    const where = unsetMentions(input.search);
    const [rows, total, counts] = await Promise.all([
      prisma.articleMention.findMany({
        where, orderBy: [{ article: { publishedAt: "desc" } }, { createdAt: "asc" }, { id: "asc" }],
        take: PAGE_SIZE, skip: (input.page - 1) * PAGE_SIZE,
        select: { id: true, name: true, origin: true, phoneE164: true, article: { select: { id: true, title: true } } },
      }),
      prisma.articleMention.count({ where }), countSalesFilters(now),
    ]);
    return { ...base, total, counts, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)), clients: [] as SalesClientRow[], mentions: rows };
  }

  const conditions = [filterSql(input.filter, now)];
  if (input.search) {
    const text = like(input.search);
    const digits = phoneDigits(input.search);
    conditions.push(Prisma.sql`(c."name" ILIKE ${text} OR c."unp" ILIKE ${text} OR c."person" ILIKE ${text}
      OR c."email" ILIKE ${text} OR c."handle" ILIKE ${text}
      OR EXISTS (SELECT 1 FROM "CrmContact" p WHERE (p."leadId" = c."leadId" OR p."businessId" = c."businessId")
        AND (p."name" ILIKE ${text} OR p."email" ILIKE ${text} OR p."handle" ILIKE ${text}
          ${digits ? Prisma.sql`OR p."phoneE164" LIKE ${like(digits)}` : Prisma.empty}))
      ${digits ? Prisma.sql`OR regexp_replace(concat_ws('|', c."phone", c."phone2"), '[^0-9|]', '', 'g') LIKE ${like(digits)}` : Prisma.empty})`);
  }
  const source = Prisma.sql`${offersSource(now)} WHERE ${Prisma.join(conditions, " AND ")}`;
  // Fresh article first (the business will see it itself), then older ones, then events in the afisha, then the rest.
  const order = input.filter === "need"
    ? Prisma.sql`CASE WHEN article."at" > ${new Date(now.getTime() - 7 * DAY_MS)} THEN 0 WHEN article."at" IS NOT NULL THEN 1 WHEN events."total" > 0 THEN 2 ELSE 3 END,
        article."at" DESC NULLS LAST, events."total" DESC, c."name"`
    : Prisma.sql`(c."leadId" IS NULL AND c."businessId" IS NULL), greatest(talk."at", c."createdAt") DESC`;
  const [rows, [count], counts] = await Promise.all([
    prisma.$queryRaw<OfferRow[]>`
      SELECT ${offerColumns} ${source}
      ORDER BY ${order}, coalesce(c."leadId", c."businessId", c."placeId")
      LIMIT ${PAGE_SIZE} OFFSET ${(input.page - 1) * PAGE_SIZE}`,
    prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS "total" ${source}`,
    countSalesFilters(now),
  ]);
  const total = count?.total ?? 0;
  return {
    ...base, total, counts, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    clients: rows.map(toClientRow), mentions: [] as { id: string; name: string; origin: string; phoneE164: string | null; article: { id: string; title: string } }[],
  };
}

function toClientRow(row: OfferRow): SalesClientRow {
  const article = row.articleId ? { id: row.articleId, title: row.articleTitle!, at: row.articleAt!.toISOString() } : null;
  return {
    key: clientKey(rowRef(row)), name: row.name, registered: row.businessId !== null,
    contact: [row.person, row.phone ?? row.phone2 ?? row.email ?? row.handle].filter(Boolean).join(", "),
    stage: row.salesStage ?? "FIRST_CONTACT",
    lastContactAt: row.lastContactAt?.toISOString() ?? null, proUntil: row.proUntil?.toISOString() ?? null,
    status: row.status, article, remindAt: row.dueAt?.toISOString() ?? null,
    reason: offerReason({ registered: row.businessId !== null, article: article && { title: article.title, url: "" }, events: row.events }),
  };
}

/** The same status and reason for one client card. */
export async function loadOfferRow(ref: ClientRef, now = new Date()) {
  const column = { business: Prisma.sql`c."businessId"`, lead: Prisma.sql`c."leadId"`, place: Prisma.sql`c."placeId"` }[ref.kind];
  const [row] = await prisma.$queryRaw<OfferRow[]>`SELECT ${offerColumns} ${offersSource(now)} WHERE ${column} = ${ref.id} LIMIT 1`;
  return row ? { ...toClientRow(row), placeId: row.placeId, events: row.events } : null;
}
export type SalesClientList = Awaited<ReturnType<typeof listSalesClients>>;

export type ClientMatch = { key: string; name: string; reason: string; registered: boolean };
type MatchRow = { leadId: string | null; businessId: string | null; name: string; byUnp: boolean | null; byContact: boolean | null };

/** Same company under another spelling: by UNP, by any phone/email/account, then by name. */
async function findMatches(input: {
  name: string; unp: string | null; phones: string[]; emails: string[]; handles: string[];
}, { registeredOnly = false } = {}): Promise<ClientMatch[]> {
  const name = input.name.trim();
  const unp = /^\d{9}$/.test(input.unp ?? "") ? input.unp : null;
  const phones = input.phones.map((phone) => phone.replace(/\D/g, "")).filter((phone) => phone.length >= 9);
  const emails = input.emails.map((email) => email.toLowerCase());
  const handles = input.handles.map((handle) => handle.replace(/^@/, "").toLowerCase());
  const digits = (column: Prisma.Sql) => Prisma.sql`regexp_replace(coalesce(${column}, ''), '[^0-9]', '', 'g') = ANY(${phones}::text[])`;
  const extra = (link: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM "CrmContact" p WHERE ${link}
    AND (p."phoneE164" = ANY(${phones.map((phone) => "+" + phone)}::text[]) OR lower(p."email") = ANY(${emails}::text[])
      OR lower(ltrim(p."handle", '@')) = ANY(${handles}::text[])))`;
  const byName = name.length >= 4 ? like(name) : null;
  const leads = registeredOnly ? Prisma.empty : Prisma.sql`
    UNION ALL
    SELECT l."id", NULL, l."name", l."unp" = ${unp},
      ${digits(Prisma.sql`l."phoneE164"`)} OR lower(l."email") = ANY(${emails}::text[])
        OR lower(ltrim(l."handle", '@')) = ANY(${handles}::text[]) OR ${extra(Prisma.sql`p."leadId" = l."id"`)},
      l."name" ILIKE ${byName}
    FROM "CrmLead" l WHERE l."businessId" IS NULL`;
  const rows = await prisma.$queryRaw<MatchRow[]>`
    SELECT * FROM (
      SELECT NULL::text AS "leadId", b."id" AS "businessId", b."name"::text, b."unp" = ${unp} AS "byUnp",
        ${digits(Prisma.sql`b."phone"`)} OR ${digits(Prisma.sql`u."phoneE164"`)} OR lower(u."email") = ANY(${emails}::text[])
          OR ${extra(Prisma.sql`p."businessId" = b."id"`)} AS "byContact",
        b."name" ILIKE ${byName} AS "byName"
      FROM "Business" b JOIN "User" u ON u."id" = b."ownerUserId"
      ${leads}
    ) m WHERE m."byUnp" OR m."byContact" OR m."byName"
    ORDER BY m."byUnp" IS TRUE DESC, m."byContact" IS TRUE DESC, m."name" LIMIT 3`;
  return rows.map((row) => ({
    key: clientKey(row.businessId ? { kind: "business", id: row.businessId } : { kind: "lead", id: row.leadId! }),
    name: row.name, registered: row.businessId !== null,
    reason: row.byUnp ? "тот же УНП" : row.byContact ? "тот же контакт" : "похожее название",
  }));
}

export function findDuplicates(input: z.infer<typeof duplicateSchema>) {
  const contact = input.contact ? parseContactValue(input.contact) : null;
  return findMatches({
    name: input.name, unp: input.unp || null,
    phones: contact?.phoneE164 ? [contact.phoneE164] : [], emails: contact?.email ? [contact.email] : [],
    handles: contact?.handle ? [contact.handle] : [],
  });
}

/** Published places nobody owns and nobody has taken to work yet. */
export async function searchCatalog(search: string) {
  const places = await prisma.place.findMany({
    where: {
      status: "PUBLISHED", ownerBusinessId: null, crmLead: null,
      ...(search ? { title: { contains: search, mode: "insensitive" } } : {}),
    },
    orderBy: [{ title: "asc" }, { id: "asc" }], take: 20,
    select: { id: true, title: true, phone: true, city: { select: { name: true } } },
  });
  return places.map(({ id, title, phone, city }) => ({ id, title, hint: [city?.name, phone].filter(Boolean).join(", ") }));
}

export type TimelineGroup = "talk" | "money" | "site";
export type TimelineEntry = {
  id: string; at: string; group: TimelineGroup;
  icon: "CALL" | "MESSAGE" | "MEETING" | "NOTE" | "MONEY" | "SITE";
  title: string | null; text: string; by: string | null; href?: string;
  outcome: "AGREED" | "THINKING" | "NO_ANSWER" | "REFUSED" | null;
};
export type ContactPerson = { id: string; name: string; role: string; phone: string | null; email: string | null; handle: string | null };

const TIMELINE_LIMIT = 100;
const AUTO_LIMIT = 50;
const MONEY_TYPES = ["SUBSCRIPTION_CHARGE", "SUBSCRIPTION_RENEWAL", "DEPOSIT_TOPUP", "REFUND"] satisfies Prisma.EnumBillingTransactionTypeFilter["in"];

async function loadActivities(where: Prisma.WorkItemWhereInput): Promise<TimelineEntry[]> {
  const rows = await prisma.workActivity.findMany({
    where: { workItem: { kind: "SALES", ...where } },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "asc" }], take: TIMELINE_LIMIT,
    select: {
      id: true, type: true, body: true, channel: true, direction: true, contactName: true, outcome: true, occurredAt: true,
      actor: { select: { displayName: true } },
    },
  });
  return rows.map((row) => {
    const talk = (TALK_TYPES as readonly string[]).includes(row.type);
    const side = row.direction === "OUTBOUND" ? "от нас" : row.direction === "INBOUND" ? "от клиента" : null;
    const label = row.channel ? CHANNEL_LABELS[row.channel] : talk || row.type === "NOTE" ? CONTACT_TYPE_LABELS[row.type as "CALL"] : null;
    return {
      id: row.id, at: row.occurredAt.toISOString(), group: "talk", outcome: row.outcome,
      icon: talk ? row.type as "CALL" : "NOTE",
      title: label && [label, side, row.contactName].filter(Boolean).join(", "),
      text: row.body ?? (row.type === "LEAD_CONVERSION" ? "Клиент связан с бизнесом на сайте" : ""),
      by: row.actor.displayName ?? "Администратор",
    };
  });
}

async function loadSiteHistory(businessId: string, createdAt: Date): Promise<TimelineEntry[]> {
  const auto = { title: null, by: null, outcome: null };
  const [threads, transactions, checks] = await Promise.all([
    prisma.supportThread.findMany({
      where: { businessId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: AUTO_LIMIT,
      select: { id: true, subject: true, createdAt: true },
    }),
    prisma.billingTransaction.findMany({
      where: { billingAccount: { businessId }, status: "SUCCEEDED", type: { in: MONEY_TYPES } },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: AUTO_LIMIT,
      select: { id: true, description: true, amount: true, currency: true, occurredAt: true },
    }),
    prisma.businessVerificationLog.findMany({
      where: { businessId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: AUTO_LIMIT,
      select: { id: true, statusTo: true, createdAt: true },
    }),
  ]);
  return [
    ...threads.map((thread): TimelineEntry => {
      const invoice = thread.subject.startsWith(INVOICE_SUBJECT);
      return {
        ...auto, id: thread.id, at: thread.createdAt.toISOString(), group: invoice ? "money" : "site", icon: invoice ? "MONEY" : "SITE",
        text: invoice ? thread.subject : `Обращение в поддержку: ${thread.subject}`,
        href: invoice ? adminPath(`/billing/invoices/${thread.id}`) : `${adminPath("/support")}?thread=${encodeURIComponent(thread.id)}`,
      };
    }),
    ...transactions.map((item): TimelineEntry => ({
      ...auto, id: item.id, at: item.occurredAt.toISOString(), group: "money", icon: "MONEY",
      text: `${item.description}, ${formatAdminNumber(item.amount.abs().toNumber())} ${item.currency}`,
    })),
    ...checks.map((check): TimelineEntry => ({
      ...auto, id: check.id, at: check.createdAt.toISOString(), group: "site", icon: "SITE",
      text: `Проверка бизнеса: ${VERIFICATION_LABELS[check.statusTo].toLowerCase()}`,
    })),
    { ...auto, id: "registered", at: createdAt.toISOString(), group: "site", icon: "SITE", text: "Клиент зарегистрировался на сайте" },
  ];
}

const DEAL_CARD_SELECT = {
  salesStage: true, potentialAmountBYN: true, nextAction: true, dueAt: true, lostReason: true, doNotContact: true,
} satisfies Prisma.WorkItemSelect;
const firstDeal = {
  where: { kind: "SALES" as const }, orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], take: 1, select: DEAL_CARD_SELECT,
};
const CONTACTS = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], take: 30 };

function dealView(deal: Prisma.WorkItemGetPayload<{ select: typeof DEAL_CARD_SELECT }> | undefined) {
  return {
    stage: deal?.salesStage ?? ("FIRST_CONTACT" as SalesStage),
    amount: deal?.potentialAmountBYN?.toFixed(2).replace(/\.00$/, "") ?? "",
    next: deal?.dueAt ? { text: deal.nextAction ?? "Связаться", at: deal.dueAt.toISOString() } : null,
    lostReason: deal?.lostReason ? LOST_REASON_LABELS[deal.lostReason] : null,
    doNotContact: deal?.doNotContact ?? false,
  };
}

const person = (row: { id: string; name: string; role: string | null; phoneE164: string | null; email: string | null; handle: string | null }): ContactPerson =>
  ({ id: row.id, name: row.name, role: row.role ?? "Контакт", phone: row.phoneE164, email: row.email, handle: row.handle });

const newestFirst = (entries: TimelineEntry[]) => entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

/** A catalogue place nobody works with yet: a card without a deal. */
async function loadCatalogPlace(id: string) {
  const place = await prisma.place.findUnique({
    where: { id },
    select: {
      title: true, phone: true, phoneLabel: true, phone2: true, phone2Label: true, phone3: true, phone3Label: true, instagramHandle: true, instagramUrl: true,
      status: true, archivedAt: true, ownerBusinessId: true, crmLead: { select: { id: true, businessId: true } },
    },
  });
  if (!place) return null;
  const moved: StoredRef | null = place.ownerBusinessId ? { kind: "business", id: place.ownerBusinessId }
    : place.crmLead ? place.crmLead.businessId ? { kind: "business", id: place.crmLead.businessId } : { kind: "lead", id: place.crmLead.id } : null;
  if (moved) return { movedTo: moved };
  if (place.status !== "PUBLISHED" || place.archivedAt) return null;
  const phones = [[place.phone, place.phoneLabel], [place.phone2, place.phone2Label], [place.phone3, place.phone3Label]] as const;
  const empty = { role: "Со страницы места", phoneE164: null, email: null, handle: null };
  const people = [
    ...phones.flatMap(([phone, label], index) => phone ? [person({ ...empty, id: `phone${index}`, name: label || "Телефон", phoneE164: phone })] : []),
    ...(place.instagramHandle || place.instagramUrl ? [person({ ...empty, id: "instagram", name: "Instagram", handle: place.instagramHandle || place.instagramUrl })] : []),
  ];
  return {
    movedTo: null, key: clientKey({ kind: "place", id }), leadId: null, name: place.title, registered: false, proUntil: null,
    source: CATALOG_SOURCE, unp: null, people, matches: [] as ClientMatch[], businessHref: null,
    onSite: `Место «${place.title}» в каталоге, без владельца`, ...dealView(undefined), timeline: [] as TimelineEntry[],
  };
}

/** `movedTo` — the lead has registered, its card now lives under the business. */
export async function loadSalesClient(ref: ClientRef, now = new Date()) {
  if (ref.kind === "place") return loadCatalogPlace(ref.id);
  if (ref.kind === "lead") {
    const lead = await prisma.crmLead.findUnique({
      where: { id: ref.id },
      include: { workItems: firstDeal, contacts: CONTACTS, place: { select: { id: true, title: true } } },
    });
    if (!lead) return null;
    if (lead.businessId) return { movedTo: { kind: "business", id: lead.businessId } as StoredRef };
    const people = [
      ...(lead.contactName || lead.phoneE164 || lead.email || lead.handle
        ? [person({ ...lead, id: "main", name: lead.contactName ?? "Общий контакт", role: "Основной контакт" })] : []),
      ...lead.contacts.map(person),
    ];
    const [activities, matches] = await Promise.all([
      loadActivities({ leadId: lead.id }),
      findMatches({
        name: lead.name, unp: lead.unp, phones: people.flatMap((p) => p.phone ?? []),
        emails: people.flatMap((p) => p.email ?? []), handles: people.flatMap((p) => p.handle ?? []),
      }, { registeredOnly: true }),
    ]);
    return {
      movedTo: null, key: clientKey(ref), leadId: lead.id, name: lead.name, registered: false, proUntil: null,
      source: lead.source, unp: lead.unp, people, matches, businessHref: null,
      onSite: lead.place ? `Место «${lead.place.title}» в каталоге, без владельца` : "Нет публикаций",
      ...dealView(lead.workItems[0]),
      timeline: newestFirst([...activities, {
        id: "created", at: lead.createdAt.toISOString(), group: "site", icon: "SITE", title: null,
        text: "Добавлен в продажи", by: null, outcome: null,
      }]),
    };
  }

  const business = await prisma.business.findUnique({
    where: { id: ref.id },
    select: {
      id: true, name: true, unp: true, phone: true, createdAt: true,
      owner: { select: { displayName: true, email: true, phoneE164: true } },
      commercialCounterparty: { select: { contactName: true, phoneE164: true } },
      crmContacts: CONTACTS, workItems: firstDeal,
      convertedCrmLeads: { orderBy: { createdAt: "asc" }, take: 1, select: { source: true } },
      billingAccount: { select: { subscriptions: {
        where: {
          status: { in: ["ACTIVE", "TRIALING"] }, plan: { code: { in: PRO_PLAN_CODES } },
          currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now },
        },
        orderBy: { currentPeriodEnd: "desc" }, take: 1, select: { currentPeriodEnd: true },
      } } },
    },
  });
  if (!business) return null;
  const { owner, commercialCounterparty: payer } = business;
  const [activities, site, places, offers, events] = await Promise.all([
    loadActivities({ businessId: business.id }),
    loadSiteHistory(business.id, business.createdAt),
    prisma.place.count({ where: { ownerBusinessId: business.id } }),
    prisma.offer.count({ where: { place: { ownerBusinessId: business.id } } }),
    prisma.activity.count({ where: { type: "EVENT", owner: { business: { id: business.id } } } }),
  ]);
  return {
    movedTo: null, key: clientKey(ref), leadId: null, name: business.name, registered: true,
    proUntil: business.billingAccount?.subscriptions[0]?.currentPeriodEnd.toISOString() ?? null,
    source: business.convertedCrmLeads[0]?.source ?? null, unp: business.unp, matches: [] as ClientMatch[],
    businessHref: adminPath(`/b2b/partners/${business.id}`),
    onSite: `Места: ${places}, предложения: ${offers}, события: ${events}`,
    people: [
      person({ id: "owner", name: owner.displayName ?? "Владелец", role: "Владелец", phoneE164: business.phone ?? owner.phoneE164, email: owner.email, handle: null }),
      ...(payer && (payer.contactName || payer.phoneE164)
        ? [person({ id: "payer", name: payer.contactName ?? "Контакт по договору", role: "По договору", phoneE164: payer.phoneE164, email: null, handle: null })] : []),
      ...business.crmContacts.map(person),
    ],
    ...dealView(business.workItems[0]),
    timeline: newestFirst([...activities, ...site]),
  };
}
export type SalesClient = Exclude<NonNullable<Awaited<ReturnType<typeof loadSalesClient>>>, { movedTo: StoredRef }>;
