import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { ARTICLE_SOURCE, clientKey } from "@/features/sales/model";
import {
  findMentions, instagramAccount, mentionName, quotedNames, websiteHost, type FoundMention, type MentionOrigin,
} from "@/features/sales/articleMentions";
import { prismaBase } from "@/lib/prisma";
import { parseArticleContentJson } from "@/lib/publications/articleMvp";
import { getPublicPublishedArticleWhere } from "@/server/public/publicContentVisibility";
import { WorkDomainError } from "@/server/services/work/workService";
import { leadFromPlace } from "./salesService";
import type { mentionAddSchema, mentionDecisionSchema } from "./salesSchemas";

/**
 * «О ком материал»: who an article is about and whether we can offer them their own page.
 * The text is searched on every save; the choice of an editor is never overwritten.
 */
type Tx = Prisma.TransactionClient;
type Staff = { id: string; role: "ADMIN" | "MODERATOR" };
const MAX_MENTIONS = 60;
const digitsOf = (value: string | null) => (value ?? "").replace(/\D/g, "");

type PlaceMatch = {
  id: string; title: string; cityId: string | null; ownerBusinessId: string | null;
  phone: string | null; phone2: string | null; phone3: string | null; website: string | null; instagramHandle: string | null; instagramUrl: string | null;
};
type Candidate = Omit<FoundMention, "entity"> & { place: PlaceMatch | null; businessId: string | null; certain: boolean };

const PLACE_COLUMNS = Prisma.sql`p."id", p."title", p."cityId", p."ownerBusinessId", p."phone", p."phone2", p."phone3", p."website", p."instagramHandle", p."instagramUrl"`;
const handleOf = (place: PlaceMatch) =>
  ((place.instagramUrl && instagramAccount(place.instagramUrl)) || place.instagramHandle || "").replace(/^@?/, "@").toLowerCase();
/** «Кафе «Енотик»» is known both by the whole title and by the name in quotes. */
const titleNames = (title: string) => [mentionName(title), ...[...title.matchAll(/[«„“"]([^»”“"]+)[»”“"]/g)].map((match) => mentionName(match[1]!))];

async function loadPlaces(tx: Tx, found: FoundMention[], names: string[]): Promise<PlaceMatch[]> {
  const phones = found.flatMap((mention) => mention.phones.map(digitsOf));
  const handles = found.flatMap((mention) => mention.handles.map((handle) => handle.slice(1)));
  const hosts = found.flatMap((mention) => mention.websites.flatMap((url) => websiteHost(url) ?? []));
  const wanted = [...new Set([...names, ...found.map((mention) => mention.name)].map(mentionName).filter((name) => name.length >= 3))];
  if (!phones.length && !handles.length && !hosts.length && !wanted.length) return [];
  const digits = (column: string) => Prisma.sql`regexp_replace(coalesce(p.${Prisma.raw(`"${column}"`)}, ''), '[^0-9]', '', 'g') = ANY(${phones}::text[])`;
  const plain = (value: Prisma.Sql) => Prisma.sql`trim(replace(translate(lower(${value}), '«»„“”"''', ''), 'ё', 'е')) = ANY(${wanted}::text[])`;
  return tx.$queryRaw<PlaceMatch[]>`
    SELECT ${PLACE_COLUMNS} FROM "Place" p
    WHERE p."archivedAt" IS NULL AND p."status" NOT IN ('DELETED', 'ARCHIVED', 'REJECTED') AND (
      ${digits("phone")} OR ${digits("phone2")} OR ${digits("phone3")}
      OR lower(ltrim(p."instagramHandle", '@')) = ANY(${handles}::text[])
      OR lower(substring(p."instagramUrl" from 'instagram\\.com/([A-Za-z0-9._]+)')) = ANY(${handles}::text[])
      OR regexp_replace(lower(coalesce(p."website", '')), '^(https?://)?(www\\.)?([^/?#:]+).*$', '\\3') = ANY(${hosts}::text[])
      OR ${plain(Prisma.sql`p."title"`)} OR ${plain(Prisma.sql`substring(p."title" from '[«„“"]([^»”“"]+)[»”“"]')`)})
    ORDER BY p."id" LIMIT 500`;
}

/** One place or none: a phone shared by a whole network says nothing about which branch is meant. */
function pickPlace(places: PlaceMatch[], name: string, cityId: string | null): PlaceMatch | null {
  let left = places;
  for (const better of [(place: PlaceMatch) => titleNames(place.title).includes(mentionName(name)), (place: PlaceMatch) => place.cityId !== null && place.cityId === cityId]) {
    const narrowed = left.filter(better);
    if (narrowed.length) left = narrowed;
  }
  return left.length === 1 ? left[0]! : null;
}

async function findBusinesses(tx: Tx, phones: string[], handles: string[]) {
  if (!phones.length && !handles.length) return [];
  return tx.$queryRaw<{ id: string; phone: string; handle: string | null }[]>`
    SELECT b."id", regexp_replace(coalesce(c."phone", ''), '[^0-9]', '', 'g') AS "phone", lower(ltrim(c."handle", '@')) AS "handle"
    FROM "Business" b JOIN "User" u ON u."id" = b."ownerUserId"
    CROSS JOIN LATERAL (
      SELECT b."phone" AS "phone", NULL::text AS "handle" UNION ALL SELECT u."phoneE164", NULL
      UNION ALL SELECT p."phoneE164", p."handle" FROM "CrmContact" p WHERE p."businessId" = b."id"
    ) c
    WHERE regexp_replace(coalesce(c."phone", ''), '[^0-9]', '', 'g') = ANY(${phones}::text[]) OR lower(ltrim(c."handle", '@')) = ANY(${handles}::text[])
    ORDER BY b."id" LIMIT 200`;
}

async function resolveMentions(tx: Tx, article: {
  contentJson: unknown; cityId: string | null; linkedItems: { activityId: string | null; offerId: string | null }[];
}): Promise<Candidate[]> {
  const { blocks } = parseArticleContentJson(article.contentJson);
  const card = (origin: "EVENT" | "OFFER", id: string): FoundMention =>
    ({ origin, name: "", entity: { type: origin, id }, phones: [], email: null, websites: [], handles: [] });
  const found = [
    ...findMentions(blocks),
    ...article.linkedItems.flatMap((item) => item.activityId ? [card("EVENT", item.activityId)] : item.offerId ? [card("OFFER", item.offerId)] : []),
  ].slice(0, MAX_MENTIONS * 2);
  const names = quotedNames(blocks);
  const idsOf = (type: string) => found.flatMap((mention) => mention.entity?.type === type ? [mention.entity.id] : []);

  const [events, offers, matches, businesses] = [
    await tx.activity.findMany({ where: { id: { in: idsOf("EVENT") } }, select: { id: true, placeId: true, venue: { select: { placeId: true } } } }),
    await tx.offer.findMany({ where: { id: { in: idsOf("OFFER") } }, select: { id: true, placeId: true } }),
    await loadPlaces(tx, found, names),
    await findBusinesses(tx, found.flatMap((mention) => mention.phones.map(digitsOf)), found.flatMap((mention) => mention.handles.map((handle) => handle.slice(1)))),
  ];
  const placeOfEntity = new Map<string, string | null>([
    ...idsOf("PLACE").map((id) => [id, id] as const),
    ...events.map((event) => [event.id, event.venue?.placeId ?? event.placeId] as const),
    ...offers.map((offer) => [offer.id, offer.placeId] as const),
  ]);
  const cardIds = [...new Set([...placeOfEntity.values()].filter((id): id is string => id !== null))];
  const cards = new Map((cardIds.length ? await tx.$queryRaw<PlaceMatch[]>`SELECT ${PLACE_COLUMNS} FROM "Place" p WHERE p."id" = ANY(${cardIds}::text[])` : [])
    .map((place) => [place.id, place]));

  const candidates: Candidate[] = [];
  const taken = new Map<string, Candidate>();
  const add = (candidate: Candidate) => {
    // The same place met as a card and as a phone number is one line.
    const known = candidate.place ? taken.get(candidate.place.id) : undefined;
    if (known) {
      known.phones = [...new Set([...known.phones, ...candidate.phones])];
      known.handles = [...new Set([...known.handles, ...candidate.handles])];
      if (candidate.certain && !known.certain) Object.assign(known, { certain: true, origin: candidate.origin });
      return;
    }
    if (candidate.place) taken.set(candidate.place.id, candidate);
    candidates.push(candidate);
  };

  for (const { entity, ...mention } of found) {
    if (entity) {
      const place = cards.get(placeOfEntity.get(entity.id) ?? "");
      // An event may belong to another organiser, so its venue is only a suggestion.
      if (place) add({ ...mention, name: place.title, place, businessId: place.ownerBusinessId, certain: entity.type !== "EVENT" });
      if (place || !mention.phones.length) continue;
    }
    const phones = mention.phones.map(digitsOf);
    const hosts = mention.websites.map(websiteHost);
    const same = matches.filter((place) => [place.phone, place.phone2, place.phone3].some((phone) => phone && phones.includes(digitsOf(phone)))
      || mention.handles.includes(handleOf(place)) || (place.website !== null && hosts.includes(websiteHost(place.website) ?? "")));
    const place = pickPlace(same.length ? same : matches.filter((item) => titleNames(item.title).includes(mentionName(mention.name))), mention.name, article.cityId);
    const business = businesses.find((item) => phones.includes(item.phone) || (item.handle && mention.handles.includes(`@${item.handle}`)));
    add({
      ...mention, name: mention.name || place?.title || mention.phones[0] || mention.handles[0] || "Без названия",
      place, businessId: place?.ownerBusinessId ?? (place ? null : business?.id ?? null), certain: false,
    });
  }
  for (const name of names) {
    const place = pickPlace(matches.filter((item) => titleNames(item.title).includes(mentionName(name))), name, article.cityId);
    if (place) add({ origin: "TEXT", name: place.title, phones: [], email: null, websites: [], handles: [], place, businessId: place.ownerBusinessId, certain: false });
  }
  return candidates.slice(0, MAX_MENTIONS);
}

function keyOf(candidate: Candidate): string {
  if (candidate.place) return `place:${candidate.place.id}`;
  if (candidate.phones[0]) return `tel:${candidate.phones[0]}`;
  if (candidate.handles[0]) return `ig:${candidate.handles[0]}`;
  if (candidate.websites[0]) return `site:${websiteHost(candidate.websites[0])}`.slice(0, 300);
  return candidate.email ? `mail:${candidate.email}`.slice(0, 300) : `name:${mentionName(candidate.name)}`;
}

/** A client added from an article and never contacted disappears together with its last mention. */
async function dropUnusedLead(tx: Tx, leadId: string) {
  await tx.crmLead.deleteMany({
    where: { id: leadId, source: ARTICLE_SOURCE, businessId: null, placeId: null, workItems: { none: {} }, contacts: { none: {} }, mentions: { none: {} } },
  });
}

const lockArticle = (tx: Tx, articleId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"article-mentions:" + articleId}))`;

/** Called after every save of an article, and once for the articles written before this section existed. */
export async function syncArticleMentions(articleId: string): Promise<void> {
  await prismaBase.$transaction(async (tx) => {
    await lockArticle(tx, articleId);
    const article = await tx.article.findUnique({
      where: { id: articleId },
      select: { contentJson: true, cityId: true, linkedItems: { select: { activityId: true, offerId: true }, orderBy: { position: "asc" } }, mentions: true },
    });
    if (!article) return;
    const wanted = new Map<string, Candidate>();
    for (const candidate of await resolveMentions(tx, article)) {
      const key = keyOf(candidate);
      if (!wanted.has(key)) wanted.set(key, candidate);
    }

    const left = [...article.mentions];
    const take = (test: (row: (typeof left)[number]) => boolean) => {
      const index = left.findIndex(test);
      return index < 0 ? null : left.splice(index, 1)[0]!;
    };
    for (const [key, candidate] of wanted) {
      const phone = candidate.phones[0] ?? null;
      const handle = candidate.handles[0] ?? null;
      // A place may have been created for this phone since the last save: it is still the same line.
      const row = take((item) => item.key === key)
        ?? take((item) => (candidate.place !== null && item.placeId === candidate.place.id) || (phone !== null && item.phoneE164 === phone));
      const contacts = { phoneE164: phone, email: candidate.email, website: candidate.websites[0]?.slice(0, 2048) ?? null, handle: handle?.slice(0, 200) ?? null };
      const links = { placeId: candidate.place?.id ?? null, businessId: candidate.businessId };
      const decision = candidate.certain ? candidate.businessId ? "CLIENT" as const : "PLACE" as const : null;
      if (!row) {
        await tx.articleMention.create({ data: { articleId, key, name: candidate.name.slice(0, 200), origin: candidate.origin, ...contacts, ...links, decision } });
      } else if (row.decision) {
        // Chosen already: only contacts follow the text.
        if (!row.key.startsWith("manual:")) await tx.articleMention.update({ where: { id: row.id }, data: contacts });
      } else {
        await tx.articleMention.update({ where: { id: row.id }, data: { key, name: candidate.name.slice(0, 200), origin: candidate.origin, ...contacts, ...links, decision } });
      }
    }
    const gone = left.filter((row) => !row.key.startsWith("manual:"));
    await tx.articleMention.deleteMany({ where: { id: { in: gone.map((row) => row.id) } } });
    for (const row of gone) if (row.leadId) await dropUnusedLead(tx, row.leadId);
    // Raw on purpose: a check is not an edit, `updatedAt` must not move.
    await tx.$executeRaw`UPDATE "Article" SET "mentionsCheckedAt" = now() WHERE "id" = ${articleId}`;
  }, { timeout: 20_000 });
}

/** The next portion of published articles that were never searched. */
export async function scanArticles(limit = 5): Promise<{ checked: number; left: number }> {
  const where = { ...getPublicPublishedArticleWhere(), mentionsCheckedAt: null } satisfies Prisma.ArticleWhereInput;
  const articles = await prismaBase.article.findMany({ where, orderBy: [{ publishedAt: "desc" }, { id: "asc" }], take: limit, select: { id: true } });
  for (const { id } of articles) await syncArticleMentions(id);
  return { checked: articles.length, left: await prismaBase.article.count({ where }) };
}

export async function listArticleMentions(articleId: string, role: Staff["role"]) {
  const rows = await prismaBase.articleMention.findMany({
    where: { articleId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      place: { select: { id: true, title: true, status: true, ownerBusinessId: true, crmLead: { select: { id: true, businessId: true } }, city: { select: { name: true } } } },
      business: { select: { id: true, name: true } },
    },
  });
  return rows.map((row) => {
    const business = row.businessId ?? row.place?.ownerBusinessId ?? row.place?.crmLead?.businessId ?? null;
    const lead = row.leadId ?? row.place?.crmLead?.id ?? null;
    const sold = row.decision !== null && row.decision !== "SKIP";
    return {
      id: row.id, name: row.name, origin: row.origin as MentionOrigin, decision: row.decision, unp: row.unp,
      contact: row.phoneE164 ?? row.handle ?? row.email ?? (row.website && websiteHost(row.website)),
      place: row.place && { id: row.place.id, title: row.place.title, draft: row.place.status !== "PUBLISHED", city: row.place.city?.name ?? null },
      client: business !== null,
      // Clients and their contacts belong to the administrator.
      salesKey: role === "ADMIN" && sold
        ? business ? clientKey({ kind: "business", id: business }) : lead ? clientKey({ kind: "lead", id: lead }) : row.placeId ? clientKey({ kind: "place", id: row.placeId }) : null
        : null,
    };
  });
}
export type ArticleMentionRow = Awaited<ReturnType<typeof listArticleMentions>>[number];

type NewClient = { name: string; unp?: string | null; contact: { phoneE164: string | null; email: string | null; handle: string | null } | null };

/** Adds a client without a page. The same company, found by УНП or contact, is never added twice. */
async function listClient(tx: Tx, actor: Staff, input: NewClient): Promise<{ leadId: string } | { businessId: string }> {
  const { contact, unp } = input;
  if (unp) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"crm-unp:" + unp}))`;
  const business = unp ? await tx.business.findFirst({ where: { unp }, select: { id: true } }) : null;
  if (business) return { businessId: business.id };
  const same: Prisma.CrmLeadWhereInput[] = [
    ...(unp ? [{ unp }] : []), ...(contact?.phoneE164 ? [{ phoneE164: contact.phoneE164 }] : []),
    ...(contact?.email ? [{ email: contact.email }] : []), ...(contact?.handle ? [{ handle: { equals: contact.handle, mode: "insensitive" as const } }] : []),
  ];
  const known = same.length ? await tx.crmLead.findFirst({ where: { OR: same }, orderBy: { createdAt: "asc" }, select: { id: true, businessId: true } }) : null;
  if (known) return known.businessId ? { businessId: known.businessId } : { leadId: known.id };
  const lead = await tx.crmLead.create({ data: { name: input.name, unp: unp ?? null, source: ARTICLE_SOURCE, ...contact } });
  await tx.adminAuditLog.create({ data: { actorId: actor.id, actorRole: actor.role, action: "CREATE", entityType: "CrmLead", entityId: lead.id } });
  return { leadId: lead.id };
}

const linkTo = (client: { leadId: string } | { businessId: string }) =>
  "businessId" in client ? { decision: "CLIENT" as const, businessId: client.businessId, leadId: null } : { decision: "LISTED" as const, leadId: client.leadId, businessId: null };

export async function addMention(actor: Staff, articleId: string, input: z.infer<typeof mentionAddSchema>) {
  await prismaBase.$transaction(async (tx) => {
    await lockArticle(tx, articleId);
    const key = `manual:${input.requestKey}`;
    if (!await tx.article.findUnique({ where: { id: articleId }, select: { id: true } })) throw new WorkDomainError("NOT_FOUND", "Статья не найдена");
    if (await tx.articleMention.findUnique({ where: { articleId_key: { articleId, key } }, select: { id: true } })) return;
    if (await tx.articleMention.count({ where: { articleId } }) >= MAX_MENTIONS * 2) throw new WorkDomainError("CONFLICT", "В статье уже слишком много записей");
    const client = await listClient(tx, actor, input);
    await tx.articleMention.create({ data: { articleId, key, name: input.name, origin: "MANUAL", unp: input.unp ?? null, ...input.contact, ...linkTo(client) } });
  });
}

/** Undoes the previous choice, so that «Изменить» starts from a clean line. */
async function resetMention(tx: Tx, row: { id: string; decision: string | null; placeId: string | null; leadId: string | null }) {
  await tx.articleMention.update({ where: { id: row.id }, data: { decision: null, leadId: null } });
  if (row.decision === "SKIP" && row.placeId) await tx.placeSalesState.updateMany({ where: { placeId: row.placeId }, data: { doNotOffer: false } });
  if (row.leadId) await dropUnusedLead(tx, row.leadId);
}

export async function decideMention(actor: Staff, articleId: string, mentionId: string, input: z.infer<typeof mentionDecisionSchema>) {
  await prismaBase.$transaction(async (tx) => {
    await lockArticle(tx, articleId);
    const row = await tx.articleMention.findFirst({ where: { id: mentionId, articleId }, include: { article: { select: { cityId: true } } } });
    if (!row) throw new WorkDomainError("NOT_FOUND", "Строка не найдена. Обновите страницу.");
    if (input.action === "reset") {
      // A line typed by hand exists only because of its choice.
      if (row.key.startsWith("manual:")) {
        await tx.articleMention.delete({ where: { id: row.id } });
        if (row.leadId) await dropUnusedLead(tx, row.leadId);
      } else await resetMention(tx, row);
      return;
    }
    if (row.decision) {
      // The second click of a double click changes nothing.
      const done = { place: "PLACE", create: "PLACE", list: "LISTED", client: "CLIENT", skip: "SKIP" }[input.action];
      if (row.decision === done) return;
      await resetMention(tx, row);
    }
    const save = (data: Prisma.ArticleMentionUncheckedUpdateInput) => tx.articleMention.update({ where: { id: row.id }, data });

    if (input.action === "skip") {
      await save({ decision: "SKIP" });
      if (row.placeId) {
        await tx.placeSalesState.upsert({ where: { placeId: row.placeId }, create: { placeId: row.placeId, doNotOffer: true }, update: { doNotOffer: true } });
      }
    } else if (input.action === "client") {
      const place = row.placeId ? await tx.place.findUnique({ where: { id: row.placeId }, select: { ownerBusinessId: true } }) : null;
      const businessId = row.businessId ?? place?.ownerBusinessId;
      if (!businessId) throw new WorkDomainError("CONFLICT", "Такого клиента у нас пока нет");
      await save({ decision: "CLIENT", businessId });
    } else if (input.action === "list") {
      await save({ ...linkTo(await listClient(tx, actor, input)), name: input.name, unp: input.unp ?? null });
    } else {
      const placeId = input.action === "place" ? input.placeId : (await tx.place.create({
        // A draft: the page appears on the site only after the editor fills it in and publishes it.
        data: {
          title: row.name, shortDesc: "", status: "DRAFT", createdByUserId: actor.id, createRequestId: `mention-${randomUUID()}`, cityId: row.article.cityId,
          phone: row.phoneE164, website: row.website, instagramHandle: row.handle?.replace(/^@/, "") ?? null,
        },
        select: { id: true },
      })).id;
      const place = await tx.place.findFirst({ where: { id: placeId, archivedAt: null }, select: { id: true, status: true, ownerBusinessId: true } });
      if (!place) throw new WorkDomainError("NOT_FOUND", "Место не найдено");
      // A published place is in the sales list by itself, a draft needs a client to be seen there.
      if (!place.ownerBusinessId && place.status !== "PUBLISHED") await leadFromPlace(tx, actor, place.id, ARTICLE_SOURCE);
      await save({ decision: place.ownerBusinessId ? "CLIENT" : "PLACE", placeId: place.id, businessId: place.ownerBusinessId });
    }
  });
}
