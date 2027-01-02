import "server-only";

import { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
  CHANNEL_LABELS, CONTACT_TYPE_LABELS, LOST_REASON_LABELS, SALES_STAGES,
  clientKey, parseContactValue, type ClientRef, type SalesStage,
} from "@/features/sales/model";
import { VERIFICATION_LABELS } from "@/features/work/client360Model";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
import { formatAdminNumber } from "@/lib/admin/formatRu";
import { PRO_PLAN_CODES } from "@/lib/billing/proTerms";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { prismaBase as prisma } from "@/lib/prisma";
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
};

/** Unregistered leads and registered businesses in one list, filtered and paged by the database. */
export async function listSalesClients(input: z.infer<typeof clientListSchema>, now = new Date()) {
  const conditions: Prisma.Sql[] = [];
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
  if (input.filter === "leads") conditions.push(Prisma.sql`c."businessId" IS NULL`);
  if (input.filter === "registered") conditions.push(Prisma.sql`c."businessId" IS NOT NULL`);
  if (input.filter === "pro") conditions.push(Prisma.sql`pro."until" IS NOT NULL`);
  if (input.filter === "silent") {
    conditions.push(Prisma.sql`(talk."at" IS NULL OR talk."at" < ${new Date(now.getTime() - 30 * DAY_MS)})`);
  }
  const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
  const source = Prisma.sql`
    FROM (
      SELECT l."id" AS "leadId", NULL::text AS "businessId", l."name"::text, l."unp"::text, l."contactName"::text AS "person",
        l."email"::text, l."handle"::text, l."phoneE164"::text AS "phone", NULL::text AS "phone2", l."createdAt"
      FROM "CrmLead" l WHERE l."businessId" IS NULL
      UNION ALL
      SELECT NULL, b."id", b."name", b."unp", u."displayName", u."email", NULL, b."phone", u."phoneE164", b."createdAt"
      FROM "Business" b JOIN "User" u ON u."id" = b."ownerUserId"
    ) c
    LEFT JOIN LATERAL (
      SELECT w."id", w."salesStage" FROM "WorkItem" w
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
    ${where}`;
  const [rows, [count]] = await Promise.all([
    prisma.$queryRaw<{
      leadId: string | null; businessId: string | null; name: string; person: string | null; email: string | null;
      handle: string | null; phone: string | null; phone2: string | null; salesStage: SalesStage | null;
      lastContactAt: Date | null; proUntil: Date | null;
    }[]>`
      SELECT c."leadId", c."businessId", c."name", c."person", c."email", c."handle", c."phone", c."phone2",
        deal."salesStage"::text AS "salesStage", talk."at" AS "lastContactAt", pro."until" AS "proUntil"
      ${source}
      ORDER BY greatest(talk."at", c."createdAt") DESC, coalesce(c."leadId", c."businessId")
      LIMIT ${PAGE_SIZE} OFFSET ${(input.page - 1) * PAGE_SIZE}`,
    prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS "total" ${source}`,
  ]);
  const total = count?.total ?? 0;
  return {
    search: input.search, filter: input.filter, page: input.page, total,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    clients: rows.map((row): SalesClientRow => ({
      key: clientKey(row.businessId ? { kind: "business", id: row.businessId } : { kind: "lead", id: row.leadId! }),
      name: row.name, registered: row.businessId !== null,
      contact: [row.person, row.phone ?? row.phone2 ?? row.email ?? row.handle].filter(Boolean).join(", "),
      stage: row.salesStage ?? "FIRST_CONTACT",
      lastContactAt: row.lastContactAt?.toISOString() ?? null, proUntil: row.proUntil?.toISOString() ?? null,
    })),
  };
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

/** `movedTo` — the lead has registered, its card now lives under the business. */
export async function loadSalesClient(ref: ClientRef, now = new Date()) {
  if (ref.kind === "lead") {
    const lead = await prisma.crmLead.findUnique({
      where: { id: ref.id },
      include: { workItems: firstDeal, contacts: CONTACTS, place: { select: { id: true, title: true } } },
    });
    if (!lead) return null;
    if (lead.businessId) return { movedTo: { kind: "business", id: lead.businessId } as ClientRef };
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
export type SalesClient = Exclude<NonNullable<Awaited<ReturnType<typeof loadSalesClient>>>, { movedTo: ClientRef }>;
