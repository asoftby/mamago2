import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceBuyer, invoiceNumber, invoiceStatus } from "./documents";
import { type PrintableInvoice, renderAct, renderInvoice, renderOffer } from "./documentHtml";

const at = (value: string) => new Date(value);
const invoice: PrintableInvoice = {
  year: 2026, sequence: 7, interval: "MONTH", amount: "59.00", status: "ISSUED",
  issuedAt: at("2026-12-25T09:00:00Z"), dueAt: at("2026-12-30T20:59:00Z"), acceptedAt: at("2026-12-25T09:00:00Z"),
  paidAt: null, periodStart: null, periodEnd: null, offerNumber: 2, offerPublishedAt: at("2026-12-01T09:00:00Z"),
  seller: {
    name: "ИП <Тест>", unp: "123456789", address: "Synthetic address", bankName: "Bank", bankCode: "TESTBY2X",
    bankAccount: "BY00TEST0000", email: "seller@example.test", phone: "+375000000000", taxNote: "Без НДС.", paymentDays: 5,
  },
  buyer: { name: "<script>alert(1)</script>", unp: "987654321", address: "Buyer address", bankName: "", bankCode: "", bankAccount: "", email: "" },
};

test("buyer snapshot names what is missing", () => {
  assert.deepEqual(invoiceBuyer(null).missing, ["название", "УНП", "юридический адрес"]);
  assert.deepEqual(invoiceBuyer({ legalName: "ООО Тест", unp: "123456789", legalAddress: null }), { buyer: null, missing: ["юридический адрес"] });
  assert.equal(invoiceBuyer({ legalName: " ООО Тест ", unp: "123456789", legalAddress: "Минск, 1" }).buyer?.name, "ООО Тест");
});

test("printed documents escape user text and show the agreed terms", () => {
  const html = renderInvoice(invoice);
  assert.ok(!html.includes("<script>") && !html.includes("<Тест>"));
  for (const part of ["Счёт № MG-2026-00007 от 25.12.2026", "59,00 BYN", "Оплатить до 30.12.2026", "версия 2 от 01.12.2026", "Без НДС."]) assert.ok(html.includes(part), part);
  assert.ok(renderInvoice({ ...invoice, status: "CANCELLED" }).includes("Не оплачивайте"));
  const paid = renderInvoice({ ...invoice, status: "PAID", paidAt: at("2026-12-26T09:00:00Z") });
  assert.ok(paid.includes("Счёт оплачен 26.12.2026") && !paid.includes("Оплатить до"));
  assert.ok(!renderOffer({ number: 1, publishedAt: invoice.issuedAt, text: "<b>x</b>" }).includes("<b>"));
});

test("an act needs a paid period", () => {
  const act = { year: 2027, sequence: 1, issuedAt: at("2027-01-25T10:00:00Z") };
  assert.throws(() => renderAct(invoice, act));
  const html = renderAct({ ...invoice, periodStart: at("2026-12-25T09:00:00Z"), periodEnd: at("2027-01-25T09:00:00Z") }, act);
  assert.ok(html.includes("Акт № MG-A-2027-00001") && html.includes("25.12.2026 – 25.01.2027"));
});

test("numbers and statuses", () => {
  assert.equal(invoiceNumber({ year: 2026, sequence: 123456 }), "MG-2026-123456");
  assert.equal(invoiceStatus(invoice, at("2026-12-26T00:00:00Z")), "Ожидает оплаты");
  assert.equal(invoiceStatus(invoice, at("2026-12-31T00:00:00Z")), "Срок оплаты истёк");
});
