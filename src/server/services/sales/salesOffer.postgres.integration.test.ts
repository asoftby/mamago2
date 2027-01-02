/**
 * Execute only on the disposable PostgreSQL started by gate-env.sh:
 * RUN_SALES_DB_TEST=1 NODE_OPTIONS=--conditions=react-server sh scripts/git/gate-env.sh pnpm exec tsx --test src/server/services/sales/salesOffer.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { clientKey, parseClientKey, type ClientRef } from "@/features/sales/model";
import { prismaBase as prisma } from "@/lib/prisma";
import { approvePlaceClaim, findApplicantBusiness, listPendingClaims, rejectPlaceClaim, submitPlaceClaim } from "@/server/services/placeClaim.service";
import { WorkDomainError } from "@/server/services/work/workService";
import { addMention, decideMention, listArticleMentions, scanArticles, syncArticleMentions } from "./articleMentions";
import { loadPlaceClaimOffer, markInviteOpened } from "./placeInvite";
import { loadSalesOffer } from "./salesOffer";
import { listSalesClients, loadOfferRow, loadSalesClient, loadSalesFunnel } from "./salesQueries";
import { clientListSchema, mentionDecisionSchema, sendOfferSchema } from "./salesSchemas";
import { changeClient, logContact, sendOffer } from "./salesService";

const DAY = 24 * 60 * 60 * 1000;
const phoneOf = () => `+37529${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
const conflict = (error: unknown) => error instanceof WorkDomainError && error.code === "CONFLICT";

test("from an article to an owner of the page", {
  skip: process.env.RUN_SALES_DB_TEST !== "1" ? "requires disposable PostgreSQL" : false, timeout: 120_000,
}, async (t) => {
  const url = process.env.DATABASE_URL;
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("Disposable localhost database required");

  const suffix = randomUUID().slice(0, 8);
  const unp = () => String(Math.floor(100_000_000 + Math.random() * 899_999_999));
  const admin = await prisma.user.create({ data: { email: `offer-admin-${suffix}@example.test`, role: "ADMIN", displayName: "Админ" } });
  const owner = await prisma.user.create({ data: { email: `offer-owner-${suffix}@example.test` } });
  const other = await prisma.user.create({ data: { email: `offer-other-${suffix}@example.test` } });
  const approved = { verificationStatus: "APPROVED", operationalStatus: "ACTIVE" } as const;
  const business = await prisma.business.create({ data: { name: `Бизнес ${suffix}`, ownerUserId: owner.id, unp: unp(), ...approved } });
  const rival = await prisma.business.create({ data: { name: `Сосед ${suffix}`, ownerUserId: other.id, unp: unp(), verificationStatus: "PENDING" } });
  const city = await prisma.city.create({ data: { name: `Город ${suffix}`, slug: `city-${suffix}`, country: { create: { name: `Страна ${suffix}`, slug: `country-${suffix}` } } } });
  const newPlace = (title: string, extra: object = {}) => prisma.place.create({
    data: { title: `${title} ${suffix}`, slug: `${randomUUID()}`, shortDesc: "Тест", status: "PUBLISHED", createdByUserId: admin.id, cityId: city.id, ...extra },
  });
  const phone = phoneOf();
  const textPhone = phoneOf();
  const [enot, quiet, mute] = [await newPlace("Енотик", { phone }), await newPlace("Тихое"), await newPlace("Музей", { phone: phoneOf() })];
  const event = (title: string, extra: object = {}) => prisma.activity.create({
    data: { title, shortDesc: "Тест", type: "EVENT", status: "PUBLISHED", scheduleMode: "ONE_TIME", ownerUserId: admin.id, placeId: enot.id, ...extra },
  });
  const [ours, foreign] = [await event("Праздник"), await event("Чужой праздник", { businessId: rival.id })];
  const text = (html: string) => ({ version: 1, blocks: [
    { id: "a", type: "activityCard", entityType: "PLACE", entityId: enot.id },
    { id: "b", type: "text", text: html },
  ] });
  const body = `<h2>«Мастерилка ${suffix}»</h2><p>Телефон ${textPhone}</p><p>А ещё «Музей ${suffix}» и <a href="tel:${phone}">звонок</a> в «Енотик ${suffix}»</p>`;
  const article = await prisma.article.create({
    data: { title: `Каникулы ${suffix}`, slug: `a-${suffix}`, status: "DRAFT", publicationType: "BREAKING_NEWS", cityId: city.id, contentJson: text(body) },
  });
  const staff = { id: admin.id, role: "ADMIN" as const };
  const place = (id: string): ClientRef => ({ kind: "place", id });
  const list = (filter: string, search = suffix) => listSalesClients(clientListSchema.parse({ search, filter, page: 1 }));
  const statusOf = async (ref: ClientRef) => (await loadOfferRow(ref))?.status;
  const letter = (extra: object = {}) => sendOfferSchema.parse({ text: "Здравствуйте!", channel: "TELEGRAM", requestKey: randomUUID(), ...extra });
  const decide = (id: string, input: object) => decideMention(staff, article.id, id, mentionDecisionSchema.parse(input));
  const mentions = () => listArticleMentions(article.id, "ADMIN");
  const mention = async (name: string) => (await mentions()).find((row) => row.name.startsWith(name))!;

  try {
    await t.test("an untouched catalogue place is a candidate, not a deal", async () => {
      const { clients, counts } = await list("need");
      assert.deepEqual(clients.map((client) => client.key).sort(), [clientKey(place(enot.id)), clientKey(place(mute.id))].sort());
      assert.equal(clients[0]!.key, clientKey(place(enot.id)), "events in the afisha come before a bare page");
      assert.equal(clients[0]!.reason, "EVENTS");
      assert.ok(counts.need >= 2);
      assert.equal(await statusOf(place(quiet.id)), "nocontact");
      assert.equal(await statusOf({ kind: "business", id: business.id }), "own");
      assert.equal(await prisma.crmLead.count({ where: { placeId: { in: [enot.id, quiet.id, mute.id] } } }), 0);
    });

    await t.test("the text is searched without choosing for the editor", async () => {
      await syncArticleMentions(article.id);
      await Promise.all([syncArticleMentions(article.id), syncArticleMentions(article.id)]);
      const rows = await mentions();
      assert.deepEqual(rows.map((row) => [row.name, row.origin, row.decision]).sort(), [
        [`Енотик ${suffix}`, "CARD", "PLACE"], [`Мастерилка ${suffix}`, "TEXT", null], [`Музей ${suffix}`, "TEXT", null],
      ]);
      assert.equal(rows.find((row) => row.name.startsWith("Музей"))!.place?.id, mute.id);
      assert.equal((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).updatedAt.getTime(), article.updatedAt.getTime(), "a check is not an edit");
      assert.equal((await list("unset")).mentions.length, 0, "a draft does not ask for anything in sales");
    });

    await t.test("choices survive a new save, can be changed and never double a client", async () => {
      const contact = textPhone;
      const row = await mention("Мастерилка");
      await Promise.all([decide(row.id, { action: "list", name: row.name, contact, unp: "" }), decide(row.id, { action: "list", name: row.name, contact, unp: "" })]);
      assert.equal(await prisma.crmLead.count({ where: { phoneE164: textPhone } }), 1);
      assert.equal((await list("all", "Мастерилка " + suffix)).total, 0, "hidden until the article is published");
      await syncArticleMentions(article.id);
      assert.equal((await mention("Мастерилка")).decision, "LISTED");
      await decide(row.id, { action: "reset" });
      assert.equal(await prisma.crmLead.count({ where: { phoneE164: textPhone } }), 0);
      await decide(row.id, { action: "list", name: row.name, contact, unp: "" });
      await decide((await mention("Музей")).id, { action: "skip" });
      assert.equal(await statusOf(place(mute.id)), "mute");
      assert.equal(await loadPlaceClaimOffer(mute.id, null), null, "no claim line on the page either");

      const requestKey = randomUUID();
      const manual = { name: `Клуб ${suffix}`, contact: null, unp: business.unp, requestKey };
      await addMention(staff, article.id, manual);
      await addMention(staff, article.id, manual);
      const club = (await mentions()).filter((item) => item.name.startsWith("Клуб"));
      assert.deepEqual(club.map((item) => [item.decision, item.salesKey]), [["CLIENT", clientKey({ kind: "business", id: business.id })]], "known by УНП");
      assert.equal((await listArticleMentions(article.id, "MODERATOR")).every((item) => item.salesKey === null), true);
      await decide(club[0]!.id, { action: "reset" });
    });

    await t.test("a published article puts its heroes first", async () => {
      await prisma.article.update({ where: { id: article.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
      await prisma.article.update({ where: { id: article.id }, data: { publicationType: "ARTICLE" } });
      assert.equal((await list("need")).clients.some((client) => client.reason === "ARTICLE"), false, "without an active section readers get 404");
      await prisma.article.update({ where: { id: article.id }, data: { publicationType: "BREAKING_NEWS" } });
      const { clients } = await list("need");
      assert.deepEqual(clients.map((client) => client.reason), ["ARTICLE", "ARTICLE"]);
      const lead = parseClientKey(clients.find((client) => client.name.startsWith("Мастерилка"))!.key)!;
      const client = await loadSalesClient(lead);
      assert.ok(client && !client.movedTo);
      const offer = await loadSalesOffer(lead, client);
      assert.match(offer!.letter!, new RegExp(`Каникулы ${suffix}`));
      assert.doesNotMatch(offer!.letter!, /invite/);
      const before = await loadSalesFunnel();
      assert.ok(!before.columns.some((column) => column.cards.some((card) => card.name.includes(suffix))), "candidates stay out of the funnel");
    });

    let token = "";
    let enotLead: ClientRef = place(enot.id);
    await t.test("the letter is written down once and starts the deal", async () => {
      const client = await loadSalesClient(place(enot.id));
      assert.ok(client && !client.movedTo);
      const offer = (await loadSalesOffer(place(enot.id), client))!;
      token = /invite=([\w-]{16})/.exec(offer.letter!)![1]!;
      assert.equal(/invite=([\w-]{16})/.exec((await loadSalesOffer(place(enot.id), client))!.letter!)![1], token, "the link does not change");
      assert.deepEqual(await loadPlaceClaimOffer(enot.id, token), { token });
      for (const wrong of [undefined, "x", ["a"], "AAAAAAAAAAAAAAAA"]) assert.deepEqual(await loadPlaceClaimOffer(enot.id, wrong), { token: null });
      await markInviteOpened(token);
      assert.ok((await prisma.placeSalesState.findUniqueOrThrow({ where: { placeId: enot.id } })).openedAt);

      const input = letter();
      const keys = await Promise.all([sendOffer(staff, place(enot.id), input), sendOffer(staff, place(enot.id), input)]);
      assert.equal(keys[0].key, keys[1].key);
      enotLead = parseClientKey(keys[0].key)!;
      assert.equal(enotLead.kind, "lead");
      assert.equal(await prisma.workActivity.count({ where: { type: "MESSAGE", workItem: { leadId: enotLead.id } } }), 1);
      const deal = await prisma.workItem.findFirstOrThrow({ where: { leadId: enotLead.id } });
      assert.equal(deal.salesStage, "OFFER_SENT");
      assert.ok(deal.dueAt!.getTime() > Date.now() + 2 * DAY && deal.dueAt!.getTime() < Date.now() + 4 * DAY);
      assert.equal(await statusOf(enotLead), "wait");
      assert.deepEqual(await loadSalesClient(place(enot.id)), { movedTo: enotLead });
      assert.equal((await list("all", `Енотик ${suffix}`)).total, 1, "one line, not a place and a lead");
      assert.ok((await loadSalesFunnel()).columns.find((column) => column.stage === "OFFER_SENT")!.cards.some((card) => card.name.startsWith("Енотик")));
    });

    await t.test("a refusal ends with a new article, «Не беспокоить» does not", async () => {
      await changeClient(staff, enotLead, { action: "stage", stage: "LOST", lostReason: "NOT_NEEDED" });
      assert.equal(await statusOf(enotLead), "lost");
      await prisma.article.update({ where: { id: article.id }, data: { publishedAt: new Date(Date.now() + 1000) } });
      assert.equal(await statusOf(enotLead), "need");
      await changeClient(staff, enotLead, { action: "doNotContact", value: true });
      assert.equal(await statusOf(enotLead), "mute");
      assert.equal(await loadPlaceClaimOffer(enot.id, token), null);
      await assert.rejects(sendOffer(staff, enotLead, letter()), conflict);
      await changeClient(staff, enotLead, { action: "doNotContact", value: false });
      await sendOffer(staff, enotLead, letter());
      assert.equal(await statusOf(enotLead), "wait");
      await logContact(staff, enotLead, {
        type: "CALL", text: "Ответили", direction: "INBOUND", outcome: "AGREED", occurredAt: new Date(), requestKey: randomUUID(),
        next: { text: "Ждём заявку", at: new Date(Date.now() + DAY) },
      });
      await changeClient(staff, enotLead, { action: "stage", stage: "CONTACTED" });
      assert.equal(await statusOf(enotLead), "talk");
      await sendOffer(staff, enotLead, letter());
      assert.equal(await statusOf(enotLead), "wait");
    });

    await t.test("a claim is made once, checked by a person and carries the history over", async () => {
      const results = await Promise.all([submitPlaceClaim(enot.id, business.id, owner.id), submitPlaceClaim(enot.id, business.id, owner.id)]);
      assert.equal(results.filter((result) => result.ok && result.created).length, 1);
      const rivalClaim = await submitPlaceClaim(enot.id, rival.id, other.id);
      assert.ok(rivalClaim.ok);
      assert.equal((await findApplicantBusiness(other.id))?.id, rival.id, "a new company may ask before it is checked");
      assert.equal(await findApplicantBusiness(owner.id), null);
      await prisma.businessMember.create({ data: { businessId: rival.id, userId: other.id, role: "OWNER", isActive: false } });
      assert.equal(await findApplicantBusiness(other.id), null, "a revoked owner may not");
      assert.equal(await statusOf(enotLead), "claim");
      assert.equal((await list("claim")).total, 1);
      const claims = await listPendingClaims({ placeId: enot.id });
      assert.equal(claims.length, 2);
      const claim = claims.find((item) => item.business.id === business.id)!;
      assert.deepEqual(claim.events.map((item) => item.id), [ours.id], "events of another business are not offered");

      await assert.rejects(approvePlaceClaim(rivalClaim.id, staff), conflict, "an unchecked business gets nothing");
      await assert.rejects(approvePlaceClaim(claim.id, staff, { eventIds: [ours.id, foreign.id] }), conflict);
      const untouched = await prisma.place.findUniqueOrThrow({ where: { id: enot.id } });
      assert.equal(untouched.ownerBusinessId, null, "a refused approval changes nothing");
      assert.equal(await prisma.crmLead.count({ where: { placeId: enot.id, businessId: null } }), 1);

      await approvePlaceClaim(claim.id, staff, { eventIds: [ours.id] });
      const owned = await prisma.place.findUniqueOrThrow({ where: { id: enot.id } });
      assert.equal(owned.ownerBusinessId, business.id);
      assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: ours.id } })).businessId, business.id);
      assert.equal((await prisma.activity.findUniqueOrThrow({ where: { id: foreign.id } })).businessId, rival.id);
      const ref: ClientRef = { kind: "business", id: business.id };
      assert.deepEqual(await loadSalesClient(enotLead), { movedTo: ref });
      assert.deepEqual(await loadSalesClient(place(enot.id)), { movedTo: ref });
      const client = await loadSalesClient(ref);
      assert.ok(client && !client.movedTo && client.timeline.some((entry) => entry.text === "Здравствуйте!"));
      assert.equal(await statusOf(ref), "own", "taking over the page answers the letter");
      assert.equal((await prisma.workItem.findFirstOrThrow({ where: { businessId: business.id } })).nextAction, null);
      assert.match((await loadSalesOffer(ref, client))!.letter!, /PRO/);
      assert.equal((await mention("Енотик")).decision, "CLIENT");

      assert.deepEqual(await submitPlaceClaim(enot.id, business.id, owner.id), { ok: false, code: "ALREADY_YOURS" });
      assert.deepEqual(await submitPlaceClaim(enot.id, rival.id, other.id), { ok: false, code: "ALREADY_OWNED" });
      await assert.rejects(approvePlaceClaim(claim.id, staff), conflict);
      await rejectPlaceClaim(rivalClaim.id, admin.id, "Уже есть владелец");
    });

    await t.test("«Создать место» makes a draft, a vanished mention goes away, old articles are searched", async () => {
      const row = await mention("Мастерилка");
      await decide(row.id, { action: "create" });
      const made = (await mention("Мастерилка")).place!;
      assert.equal((await prisma.place.findUniqueOrThrow({ where: { id: made.id } })).status, "DRAFT");
      assert.equal(await prisma.crmLead.count({ where: { phoneE164: textPhone } }), 1);
      assert.equal(await statusOf({ kind: "lead", id: (await prisma.crmLead.findUniqueOrThrow({ where: { placeId: made.id } })).id }), "need");
      await syncArticleMentions(article.id);
      assert.equal((await mentions()).filter((item) => item.name.startsWith("Мастерилка")).length, 1, "the new draft is the same line");

      await prisma.article.update({ where: { id: article.id }, data: { contentJson: text("<p>Пусто</p>"), mentionsCheckedAt: null } });
      for (let round = 0; round < 50 && (await scanArticles()).left > 0; round++);
      assert.deepEqual((await mentions()).map((item) => item.place?.id), [enot.id]);
    });
  } finally {
    const places = (await prisma.place.findMany({ where: { createdByUserId: admin.id }, select: { id: true } })).map(({ id }) => id);
    await prisma.workActivity.deleteMany({ where: { actorId: admin.id } });
    await prisma.workItem.deleteMany({ where: { createdById: admin.id } });
    await prisma.crmLead.deleteMany({ where: { OR: [{ placeId: { in: places } }, { name: { contains: suffix } }] } });
    await prisma.article.delete({ where: { id: article.id } });
    await prisma.activity.deleteMany({ where: { ownerUserId: admin.id } });
    await prisma.place.deleteMany({ where: { id: { in: places } } });
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.deleteMany({ where: { id: { in: [business.id, rival.id] } } });
    await prisma.city.delete({ where: { id: city.id } });
    await prisma.country.delete({ where: { id: city.countryId } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id, other.id] } } });
    await prisma.$disconnect();
  }
});
