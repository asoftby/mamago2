/**
 * Execute only on the disposable PostgreSQL started by gate-env.sh:
 * RUN_SALES_DB_TEST=1 NODE_OPTIONS=--conditions=react-server sh scripts/git/gate-env.sh pnpm exec tsx --test src/server/services/sales/salesService.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { CLIENT_LIST_FILTERS, clientKey, parseClientKey, type ClientRef } from "@/features/sales/model";
import { prismaBase as prisma } from "@/lib/prisma";
import { convertLead, WorkDomainError } from "@/server/services/work/workService";
import { countSalesDue, findDuplicates, listSalesClients, loadSalesClient, loadSalesFunnel, loadSalesToday, searchCatalog } from "./salesQueries";
import { clientListSchema, createClientSchema, logContactSchema } from "./salesSchemas";
import { addContactPerson, changeClient, createClient, createClientFromPlace, logContact, markClientPaid } from "./salesService";

const unpOf = () => String(Math.floor(100_000_000 + Math.random() * 899_999_999));
const search = (text: string, filter = "all") => listSalesClients(clientListSchema.parse({ search: text, filter, page: 1 }));

test("sales history of one client", {
  skip: process.env.RUN_SALES_DB_TEST !== "1" ? "requires disposable PostgreSQL" : false, timeout: 120_000,
}, async (t) => {
  const url = process.env.DATABASE_URL;
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("Disposable localhost database required");

  const suffix = randomUUID().slice(0, 8);
  const admin = await prisma.user.create({ data: { email: `sales-admin-${suffix}@example.test`, role: "ADMIN", displayName: "Админ" } });
  const owner = await prisma.user.create({ data: { email: `sales-owner-${suffix}@example.test` } });
  const business = await prisma.business.create({ data: { name: `Бизнес ${suffix}`, ownerUserId: owner.id, unp: unpOf(), phone: "+375 29 700-00-01" } });
  const place = await prisma.place.create({ data: { title: `Место ${suffix}`, shortDesc: "Тест", status: "PUBLISHED", createdByUserId: admin.id } });
  const actor = { id: admin.id, role: "ADMIN" as const };
  const businessRef: ClientRef = { kind: "business", id: business.id };
  const talk = (extra: object = {}) => logContactSchema.parse({
    type: "CALL", text: "Поговорили", direction: "OUTBOUND", outcome: "THINKING", occurredAt: "2026-12-30T12:00", requestKey: randomUUID(),
    next: { text: "Перезвонить", at: "2026-12-31T11:00" }, ...extra,
  });
  const create = (extra: object = {}) => createClientSchema.parse({ name: `Лид ${suffix}`, contact: `@lead_${suffix}`, requestKey: randomUUID(), ...extra });
  const open = async (ref: ClientRef) => {
    const client = await loadSalesClient(ref);
    assert.ok(client && !client.movedTo);
    return client;
  };

  try {
    await t.test("parallel first records make one deal, a repeated request one entry", async () => {
      const input = talk();
      await Promise.all([logContact(actor, businessRef, input), logContact(actor, businessRef, input), logContact(actor, businessRef, talk())]);
      assert.equal(await prisma.workItem.count({ where: { businessId: business.id } }), 1);
      assert.equal(await prisma.workActivity.count({ where: { type: "CALL", workItem: { businessId: business.id } } }), 2);
      const client = await open(businessRef);
      assert.equal(client.stage, "CONTACTED");
      assert.equal(client.next?.text, "Перезвонить");
      assert.equal(client.timeline.filter((entry) => entry.text.startsWith("Этап: Новый → Связались")).length, 1);
      assert.equal(client.timeline.at(-1)?.id === undefined, false);
      assert.ok(client.timeline.some((entry) => entry.id === "registered"));
      assert.ok(await countSalesDue(new Date("2027-01-02T09:00:00Z")) >= 1);
    });

    await t.test("refusal keeps the reason, clears the plan and can be reopened", async () => {
      await logContact(actor, businessRef, talk({ outcome: "REFUSED", lostReason: "EXPENSIVE", next: null }));
      let client = await open(businessRef);
      assert.deepEqual([client.stage, client.lostReason, client.next], ["LOST", "Дорого", null]);
      await logContact(actor, businessRef, talk({ outcome: "AGREED" }));
      client = await open(businessRef);
      assert.deepEqual([client.stage, client.lostReason], ["CONTACTED", null]);
    });

    await t.test("amount, pause and payment", async () => {
      await changeClient(actor, businessRef, { action: "amount", amount: "180.50" });
      await changeClient(actor, businessRef, { action: "doNotContact", value: true });
      await prisma.$transaction((tx) => markClientPaid(tx, admin.id, business.id));
      await prisma.$transaction((tx) => markClientPaid(tx, admin.id, business.id));
      const client = await open(businessRef);
      assert.deepEqual([client.stage, client.amount, client.doNotContact], ["WON", "180.50", true]);
      assert.equal(client.timeline.filter((entry) => entry.text === "Этап: Связались → Оплатил").length, 1);
    });

    await t.test("the same company is found and not added twice", async () => {
      await assert.rejects(createClient(actor, create({ unp: business.unp })), (error) => error instanceof WorkDomainError && error.code === "CONFLICT");
      assert.deepEqual((await findDuplicates({ name: "", contact: "", unp: business.unp! })).map((match) => match.reason), ["тот же УНП"]);
      assert.ok((await search("8 029 700 00 01")).clients.some((client) => client.key === clientKey(businessRef)), "a phone saved with spaces is found");
      assert.ok((await findDuplicates({ name: "", contact: "8 029 700 00 01", unp: "" })).some((match) => match.key === clientKey(businessRef)));
      const unp = unpOf();
      const both = await Promise.allSettled([createClient(actor, create({ unp })), createClient(actor, create({ unp }))]);
      assert.equal(both.filter((result) => result.status === "fulfilled").length, 1);
      const same = create();
      const [first, second] = [await createClient(actor, same), await createClient(actor, same)];
      assert.equal(first.key, second.key);
      await prisma.crmLead.deleteMany({ where: { name: same.name } });
    });

    await t.test("catalogue place is taken once", async () => {
      assert.ok((await searchCatalog(place.title)).some((item) => item.id === place.id));
      const keys = await Promise.all([createClientFromPlace(actor, place.id), createClientFromPlace(actor, place.id)]);
      assert.equal(keys[0].key, keys[1].key);
      assert.equal((await searchCatalog(place.title)).length, 0);
    });

    await t.test("registered lead brings history and contacts into the single deal", async () => {
      const ref = parseClientKey((await createClient(actor, create({ contactName: "Анна" }))).key)!;
      assert.ok((await search(`lead_${suffix}`, "all")).clients.some((client) => client.key === clientKey(ref)));
      await addContactPerson(actor, ref, { name: "Бухгалтер", role: null, contact: { phoneE164: "+375297000002", email: null, handle: null } });
      await logContact(actor, ref, talk({ text: "До регистрации", next: { text: "Показать кабинет", at: "2030-01-01T11:00" } }));
      await Promise.all([
        convertLead(actor, ref.id, { businessId: business.id }),
        logContact(actor, ref, talk({ text: "Во время связывания" })),
      ]);
      assert.deepEqual(await loadSalesClient(ref), { movedTo: businessRef });
      assert.equal(await prisma.workItem.count({ where: { kind: "SALES", OR: [{ businessId: business.id }, { leadId: ref.id }] } }), 1);
      const client = await open(businessRef);
      for (const text of ["До регистрации", "Во время связывания", "Поговорили"]) assert.ok(client.timeline.some((entry) => entry.text === text), text);
      assert.deepEqual(client.people.slice(1).map((person) => person.name).sort(), ["Анна", "Бухгалтер"]);
      assert.equal(client.doNotContact, true, "a request not to write survives the merge");
      assert.equal((await search("29 700 00 02")).clients[0]?.key, clientKey(businessRef));
      assert.deepEqual((await search(`lead_${suffix}`, "all")).clients.map((item) => item.key), [clientKey(businessRef)]);
    });

    await t.test("lists read without errors and treat search text literally", async () => {
      const today = await loadSalesToday();
      assert.ok(today.sections.length > 0);
      const funnel = await loadSalesFunnel();
      assert.equal(funnel.columns.length, 6);
      assert.ok(funnel.stats.contacts > 0);
      assert.equal((await search(`%${suffix}`)).total, 0);
      for (const filter of CLIENT_LIST_FILTERS) await search("", filter);
    });
  } finally {
    await prisma.workActivity.deleteMany({ where: { actorId: admin.id } });
    await prisma.workItem.deleteMany({ where: { createdById: admin.id } });
    await prisma.crmLead.deleteMany({ where: { OR: [{ name: `Лид ${suffix}` }, { placeId: place.id }] } });
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.place.delete({ where: { id: place.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
