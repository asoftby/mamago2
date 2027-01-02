import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { readInvoice } from "@/lib/billing/invoice";
import { createPage, updatePage, archivePage } from "@/lib/pages/service";
import { getCabinetOffer } from "@/server/billing/currentOffer";
import { loadInvoice } from "@/server/billing/loadInvoice";
import { saveSeller } from "@/server/billing/seller";
import { POST as createThread } from "@/app/api/support/threads/route";
import { POST as payInvoice } from "@/app/api/admin/billing/invoice-payment/route";
import { confirmInvoicePayment, confirmProPayment } from "./adminPro.service";

async function postAs(handler: (request: NextRequest) => Promise<Response>, userId: string | null, payload: object) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = { get: (name: string) => (token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined) };
  const headers = { origin: "https://business.mamago.by", host: "business.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json" };
  const request = new NextRequest("https://127.0.0.1:3000/test", { method: "POST", headers, body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: "/test", page: "/test", incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => handler(request)));
}

const seller = {
  name: "Synthetic seller", unp: "100000000", address: "Synthetic address", email: "seller@example.test",
  bankAccount: "BY00TEST00000000000000000000", bankName: "Synthetic bank", bankCode: "TESTBY22",
};

test("an issued invoice keeps its seller, plan, price and offer edition", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owners: string[] = [];
  const quarter = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro_quarter" } });
  const slug = `oferta-${randomUUID().slice(0, 8)}`;
  const edition = await createPage({ title: "Synthetic offer", slug, type: "LEGAL", status: "PUBLISHED", visibility: "PUBLIC", content: "<p>One</p>" }, admin.id);
  const document = { amount: "190.00", documentNumber: "1", documentDate: "2027-01-02" };
  const now = new Date("2027-01-02T12:00:00Z");

  // Creating requests is rate limited per user, so every case has its own owner.
  async function newBusiness() {
    const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
    owners.push(owner.id);
    const business = await prisma.business.create({ data: {
      name: "Synthetic", legalName: "Synthetic payer", subjectType: "COMPANY", unp: String(200000000 + owners.length), ownerUserId: owner.id,
      verificationStatus: "APPROVED", operationalStatus: "ACTIVE", members: { create: { userId: owner.id, role: "OWNER" } },
    } });
    const issue = async (invoice: object = { code: "business_pro_quarter", price: "190.00", offer: slug }) => {
      const response = await postAs(createThread, owner.id, { businessId: business.id, requestKey: randomUUID(), invoice });
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    return { businessId: business.id, ownerId: owner.id, issue };
  }
  const invoiceOf = async (id: string) => readInvoice((await loadInvoice(id))!.body);
  const statusOf = async (id: string) => (await prisma.supportThread.findUniqueOrThrow({ where: { id } })).status;

  try {
    await saveSeller(seller);

    await t.test("new bank details appear only in new invoices", async () => {
      const { issue } = await newBusiness();
      const before = await issue();
      await saveSeller({ ...seller, name: "New seller", bankAccount: "BY11TEST00000000000000000000" });
      const after = await issue();
      assert.deepEqual((await invoiceOf(before))?.seller, seller);
      assert.equal((await invoiceOf(after))?.seller.name, "New seller");
      await saveSeller(seller);
    });

    await t.test("an invoice is paid at its own price after the plan changed, once, and closes", async () => {
      const { businessId, issue } = await newBusiness();
      const invoiceId = await issue();
      await prisma.plan.update({ where: { id: quarter.id }, data: { price: "250.00", isActive: false } });
      try {
        await assert.rejects(confirmInvoicePayment({ invoiceId, ...document, amount: "250.00" }, admin.id, now), /AMOUNT_MISMATCH/);
        assert.equal(await statusOf(invoiceId), "NEW");
        const results = await Promise.all([1, 2, 3].map(() => confirmInvoicePayment({ invoiceId, ...document }, admin.id, now)));
        assert.equal(results.filter(result => !result.replay).length, 1);
        assert.equal(results[0].paidUntil, "2027-04-02T12:00:00.000Z");
      } finally {
        await prisma.plan.update({ where: { id: quarter.id }, data: { price: quarter.price, isActive: true } });
      }
      assert.equal(await statusOf(invoiceId), "CLOSED");
      // Another bank document cannot pay the same invoice, even after it was reopened by hand.
      await prisma.supportThread.update({ where: { id: invoiceId }, data: { status: "IN_PROGRESS" } });
      await assert.rejects(confirmInvoicePayment({ invoiceId, ...document, documentNumber: "2" }, admin.id, now), /INVOICE_PAID/);
      // One bank document pays one thing: neither a second invoice nor a payment without one.
      await assert.rejects(confirmInvoicePayment({ invoiceId: await issue(), ...document }, admin.id, now), /CONFLICT/);
      await assert.rejects(confirmProPayment({ businessId, planId: quarter.id, ...document }, admin.id, now), /CONFLICT/);
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccount: { businessId } } }), 1);
    });

    await t.test("two different documents at once pay one invoice once", async () => {
      const { businessId, issue } = await newBusiness();
      const invoiceId = await issue();
      const results = await Promise.allSettled(["1", "2"].map(documentNumber => confirmInvoicePayment({ invoiceId, ...document, documentNumber }, admin.id, now)));
      assert.deepEqual(results.map(result => result.status).sort(), ["fulfilled", "rejected"]);
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccount: { businessId } } }), 1);
    });

    await t.test("closed, advertising and foreign invoices do not start PRO", async () => {
      const { ownerId, issue } = await newBusiness();
      const closed = await issue();
      await prisma.supportThread.update({ where: { id: closed }, data: { status: "CLOSED" } });
      await assert.rejects(confirmInvoicePayment({ invoiceId: closed, ...document }, admin.id, now), /INVOICE_CLOSED/);
      const advertising = await issue({ code: "advertising", price: "50.00", offer: slug });
      await assert.rejects(confirmInvoicePayment({ invoiceId: advertising, ...document, amount: "50.00" }, admin.id, now), /PLAN_UNAVAILABLE/);
      await assert.rejects(confirmInvoicePayment({ invoiceId: "missing", ...document }, admin.id, now), /NOT_FOUND/);
      const open = await issue();
      for (const userId of [null, ownerId]) assert.equal((await postAs(payInvoice, userId, { invoiceId: open, ...document })).status, 403);
      assert.equal(await statusOf(open), "NEW");
    });

    await t.test("only an invoice accepts the offer, not a message that repeats its text", async () => {
      const { businessId, ownerId, issue } = await newBusiness();
      const first = await issue({ code: "advertising", price: "50.00", offer: slug });
      const body = (await loadInvoice(first))!.body;
      assert.equal((await getCabinetOffer(businessId))?.accepted, true);
      const next = await createPage({ title: "Next offer", slug: `${slug}-next`, type: "LEGAL", status: "PUBLISHED", visibility: "PUBLIC", content: "<p>Two</p>" }, admin.id);
      await prisma.page.update({ where: { id: next.id }, data: { publishedAt: new Date(Date.now() + 60_000) } });
      await prisma.supportMessage.create({ data: {
        threadId: first, authorId: ownerId, actor: "BUSINESS", body: body.replace(`Оферта: ${slug}\n`, `Оферта: ${slug}-next\n`),
      } });
      const offer = await getCabinetOffer(businessId);
      assert.deepEqual([offer?.offer, offer?.accepted], [`${slug}-next`, false]);
      await prisma.page.delete({ where: { id: next.id } });
    });

    await t.test("the edition an invoice points at cannot be rewritten or taken down", async () => {
      await assert.rejects(updatePage(edition.id, { content: "<p>Changed</p>" }, admin.id), /оферты нельзя менять/);
      await assert.rejects(archivePage(edition.id, admin.id), /оферты нельзя менять/);
      const hidden = await updatePage(edition.id, { title: edition.title, slug, content: edition.content, status: "PUBLISHED", visibility: "UNLISTED" }, admin.id);
      assert.deepEqual([hidden.visibility, hidden.content], ["UNLISTED", "<p>One</p>"]);
    });
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.deleteMany({ where: { ownerUserId: { in: owners } } });
    await prisma.page.deleteMany({ where: { slug: { startsWith: slug } } });
    await prisma.billingSeller.deleteMany();
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, ...owners] } } });
    await prisma.$disconnect();
  }
});
