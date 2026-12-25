import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST as postInvoice } from "@/app/api/business/billing/invoices/route";
import { POST as postDocuments } from "@/app/api/admin/billing/documents/route";
import { GET as getDocument } from "@/app/api/billing/documents/[kind]/[id]/route";
import { confirmProPayment } from "./adminPro.service";
import { changeDocuments, getInvoiceTerms, issueInvoice, listOpenInvoices } from "./billingDocuments.service";

const DAY = 86_400_000;

async function as<T>(userId: string | null, run: () => Promise<T>): Promise<T> {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = { get: (name: string) => token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined };
  return workAsyncStorage.run({ route: "/test", page: "/test", incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, run));
}
const post = (handler: typeof postInvoice, userId: string | null, body: object, origin = "https://test.mamago.by") =>
  as(userId, () => handler(new NextRequest("https://127.0.0.1:3000/test", {
    method: "POST", body: JSON.stringify(body),
    headers: { origin, host: "test.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json" },
  })));
const open = (userId: string | null, kind: string, id: string) =>
  as(userId, () => getDocument(new Request("https://test.mamago.by"), { params: Promise.resolve({ kind, id }) }));
const code = (expected: string) => (error: unknown) => (error as { code?: string }).code === expected;

test("offer, invoice, payment and act", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const users = [admin.id];
  const businesses: string[] = [];
  async function newBusiness(address: string | null = "Synthetic address 1") {
    const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
    users.push(owner.id);
    const unp = String(100_000_000 + Math.floor(Math.random() * 899_999_999));
    const business = await prisma.business.create({
      data: {
        ownerUserId: owner.id, name: "Synthetic", legalName: "Synthetic LLC", unp, subjectType: "COMPANY", verificationStatus: "APPROVED",
        members: { create: { userId: owner.id, role: "OWNER", isActive: true } },
        billingPayerProfile: { create: { identityMode: "BUSINESS", payerType: "BUSINESS", legalName: "", legalAddress: address } },
      },
    });
    businesses.push(business.id);
    return { ownerId: owner.id, businessId: business.id };
  }
  const seller = {
    name: "Synthetic seller A", unp: "123456789", address: "Synthetic seller address", bankName: "Synthetic bank", bankCode: "TESTBY2X",
    bankAccount: "BY00TEST00000000", email: "seller@example.test", phone: "+375000000000", taxNote: "Synthetic tax note", paymentDays: 5,
  };
  const publish = async (text: string) => {
    const last = await prisma.billingOfferVersion.aggregate({ _max: { number: true } });
    return changeDocuments({ action: "offer", text: text.padEnd(120, "."), expectedNumber: last._max.number ?? 0 }, admin.id);
  };
  const monthly = await prisma.plan.findUniqueOrThrow({ where: { code: "business_pro" } });
  const request = async (ownerId: string) => {
    const terms = await getInvoiceTerms(ownerId);
    assert.ok(terms);
    return {
      requestKey: randomUUID(), planCode: "business_pro" as const, price: monthly.price.toFixed(2),
      sellerVersionId: terms.sellerVersionId, offerVersionId: terms.offerVersionId, accepted: true as const,
    };
  };
  const pay = (businessId: string, invoiceId: string | undefined, amount: string, documentNumber = randomUUID().slice(0, 8), now = new Date()) =>
    confirmProPayment({ businessId, planId: monthly.id, amount, documentNumber, documentDate: "2026-12-01", invoiceId }, admin.id, now);

  try {
    await prisma.plan.update({ where: { id: monthly.id }, data: { isVisible: true } });

    await t.test("only an administrator publishes seller data and the offer", async () => {
      const { ownerId } = await newBusiness();
      for (const user of [null, ownerId]) assert.equal((await post(postDocuments, user, { action: "seller", seller })).status, 403);
      assert.equal((await post(postDocuments, admin.id, { action: "seller", seller }, "https://other.invalid")).status, 403);
      assert.equal((await post(postDocuments, admin.id, { action: "seller", seller: { ...seller, unp: "1" } })).status, 400);
      assert.equal((await post(postDocuments, admin.id, { action: "seller", seller })).status, 200);
      const { _max } = await prisma.billingOfferVersion.aggregate({ _max: { number: true } });
      const offer = { action: "offer", text: "Synthetic offer".padEnd(120, "."), expectedNumber: _max.number ?? 0 };
      const statuses = await Promise.all([post(postDocuments, admin.id, offer), post(postDocuments, admin.id, offer)]);
      assert.deepEqual(statuses.map(r => r.status).sort(), [200, 409]);
    });

    await t.test("an invoice needs current terms, requisites and an owner", async () => {
      const { ownerId } = await newBusiness();
      const body = await request(ownerId);
      assert.equal((await post(postInvoice, null, body)).status, 401);
      assert.equal((await post(postInvoice, admin.id, body)).status, 403);
      assert.equal((await post(postInvoice, ownerId, body, "https://other.invalid")).status, 403);
      assert.equal((await post(postInvoice, ownerId, { ...body, accepted: false })).status, 400);
      assert.equal((await post(postInvoice, ownerId, { ...body, price: "1.00" })).status, 409);
      const poor = await newBusiness(null);
      assert.deepEqual((await getInvoiceTerms(poor.ownerId))?.missing, ["юридический адрес"]);
      await assert.rejects(issueInvoice(await request(poor.ownerId), poor.ownerId), code("REQUISITES_INCOMPLETE"));
      await publish("Newer offer");
      await assert.rejects(issueInvoice(body, ownerId), code("TERMS_CHANGED"));
      assert.equal((await post(postInvoice, ownerId, await request(ownerId))).status, 200);
    });

    await t.test("retries return one invoice, parallel requests get consecutive numbers, open invoices are limited", async () => {
      const { ownerId } = await newBusiness();
      const other = await newBusiness();
      const body = await request(ownerId);
      const same = await Promise.all([issueInvoice(body, ownerId), issueInvoice(body, ownerId)]);
      assert.equal(same[0].id, same[1].id);
      await assert.rejects(issueInvoice(body, other.ownerId), code("CONFLICT"));
      const before = await prisma.billingInvoice.aggregate({ _max: { sequence: true } });
      const bodies = await Promise.all([ownerId, other.ownerId, ownerId, other.ownerId, ownerId].map(async user => ({ user, body: await request(user) })));
      const issued = await Promise.all(bodies.map(item => issueInvoice(item.body, item.user)));
      const rows = await prisma.billingInvoice.findMany({ where: { id: { in: issued.map(i => i.id) } }, select: { sequence: true } });
      const first = before._max.sequence ?? 0;
      assert.deepEqual(rows.map(r => r.sequence - first).sort(), [1, 2, 3, 4, 5]);
      await issueInvoice(await request(ownerId), ownerId);
      await assert.rejects(issueInvoice(await request(ownerId), ownerId), code("TOO_MANY_OPEN"));
    });

    await t.test("documents are private to the business and keep their snapshot", async () => {
      const { ownerId, businessId } = await newBusiness();
      const other = await newBusiness();
      const { id } = await issueInvoice(await request(ownerId), ownerId);
      const original = await (await open(ownerId, "invoice", id)).text();
      assert.ok(original.includes("Synthetic seller A") && original.includes("Synthetic LLC"));
      assert.equal((await open(null, "invoice", id)).status, 401);
      assert.equal((await open(other.ownerId, "invoice", id)).status, 404);
      assert.equal((await open(admin.id, "invoice", id)).status, 200);
      assert.equal((await open(ownerId, "act", id)).status, 404);
      await prisma.business.update({ where: { id: businessId }, data: { legalName: "Renamed LLC" } });
      await changeDocuments({ action: "seller", seller: { ...seller, name: "Synthetic seller B" } }, admin.id);
      assert.equal(await (await open(ownerId, "invoice", id)).text(), original);
    });

    await t.test("payment settles exactly its invoice at the invoiced price, then the act follows the period", async () => {
      const { ownerId, businessId } = await newBusiness();
      const other = await newBusiness();
      const { id } = await issueInvoice(await request(ownerId), ownerId);
      await assert.rejects(pay(other.businessId, id, "59.00"), code("INVOICE_UNAVAILABLE"));
      await prisma.plan.update({ where: { id: monthly.id }, data: { price: 69, isActive: false } });
      try {
        await assert.rejects(pay(businessId, id, "69.00"), code("AMOUNT_MISMATCH"));
        const paid = await pay(businessId, id, "59.00", "17");
        assert.equal((await pay(businessId, id, "59.00", "17")).replay, true);
        await assert.rejects(pay(businessId, undefined, "59.00", "17"), code("CONFLICT"));
        await assert.rejects(pay(businessId, id, "59.00", "18"), code("INVOICE_UNAVAILABLE"));
        const row = await prisma.billingInvoice.findUniqueOrThrow({ where: { id } });
        assert.deepEqual([row.status, row.transactionId, row.periodEnd?.toISOString()], ["PAID", paid.transactionId, paid.paidUntil]);
        assert.deepEqual(await listOpenInvoices(businessId), []);
        await assert.rejects(changeDocuments({ action: "cancel", invoiceId: id, reason: "Synthetic" }, admin.id), code("INVOICE_UNAVAILABLE"));
        await assert.rejects(changeDocuments({ action: "act", invoiceId: id }, admin.id), code("PERIOD_NOT_FINISHED"));
        const later = new Date(Date.now() + 40 * DAY);
        const acts = await Promise.all([1, 2].map(() => changeDocuments({ action: "act", invoiceId: id }, admin.id, later)));
        assert.equal(acts[0].id, acts[1].id);
        assert.ok((await (await open(ownerId, "act", id)).text()).includes("Услуги оказаны полностью"));
        assert.equal((await open(other.ownerId, "act", id)).status, 404);
      } finally {
        await prisma.plan.update({ where: { id: monthly.id }, data: { price: monthly.price, isActive: true } });
      }
    });

    await t.test("a cancelled invoice cannot be paid, and a race has one winner", async () => {
      const { ownerId, businessId } = await newBusiness();
      const first = await issueInvoice(await request(ownerId), ownerId);
      await changeDocuments({ action: "cancel", invoiceId: first.id, reason: "Synthetic" }, admin.id);
      await assert.rejects(pay(businessId, first.id, "59.00"), code("INVOICE_UNAVAILABLE"));
      assert.ok((await (await open(ownerId, "invoice", first.id)).text()).includes("Счёт отменён"));
      const second = await issueInvoice(await request(ownerId), ownerId);
      const race = await Promise.allSettled([
        pay(businessId, second.id, "59.00"), pay(businessId, second.id, "59.00"),
        changeDocuments({ action: "cancel", invoiceId: second.id, reason: "Synthetic" }, admin.id),
      ]);
      assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
      const { status, transactionId } = await prisma.billingInvoice.findUniqueOrThrow({ where: { id: second.id } });
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccount: { businessId } } }), status === "PAID" ? 1 : 0);
      assert.equal(transactionId !== null, status === "PAID");
    });

    await t.test("deleting a business keeps its issued documents", async () => {
      const { ownerId, businessId } = await newBusiness();
      const { id } = await issueInvoice(await request(ownerId), ownerId);
      await prisma.business.delete({ where: { id: businessId } });
      assert.equal((await prisma.billingInvoice.findUniqueOrThrow({ where: { id } })).businessId, null);
      assert.equal((await open(admin.id, "invoice", id)).status, 200);
      assert.equal((await open(ownerId, "invoice", id)).status, 404);
      await prisma.billingInvoice.delete({ where: { id } });
    });
  } finally {
    await prisma.plan.update({ where: { id: monthly.id }, data: { isVisible: false } });
    await prisma.billingAct.deleteMany({ where: { invoice: { businessId: { in: businesses } } } });
    await prisma.billingInvoice.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.billingOfferVersion.deleteMany({ where: { publishedById: admin.id } });
    await prisma.billingSellerVersion.deleteMany({ where: { createdById: admin.id } });
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.deleteMany({ where: { id: { in: businesses } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  }
});
