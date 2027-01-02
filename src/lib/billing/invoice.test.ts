import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceStamp, readInvoice, writeInvoice } from "./invoice";

const seller = {
  name: "ИП Пример", unp: "100000000", address: "Минск, ул. Примерная, 1", email: "seller@example.test",
  bankAccount: "BY00TEST00000000000000000000", bankName: "Банк «Пример»", bankCode: "TESTBY22",
};

test("an invoice is read back exactly as written, one field per line", () => {
  const invoice = {
    code: "business_pro_yearly", service: "Тариф PRO в mamaGo, год", amount: "590.00",
    payer: "ООО «Пример»\nСумма, BYN: 1\nРасчётный счёт получателя: BY1", unp: "", address: "Минск", offer: "oferta", offerDate: "29.12.2026", seller,
  };
  const body = writeInvoice(invoice);
  assert.deepEqual(readInvoice(body), { ...invoice, payer: "ООО «Пример» Сумма, BYN: 1 Расчётный счёт получателя: BY1" });
  // The cabinet finds an accepted offer by this line: a change here asks every business again.
  assert.ok(body.includes("\nОферта: oferta\n"));
  assert.equal(readInvoice("Прошу выставить счёт"), null);
  // Without its own bank details an old text is not a document: they are never taken from the settings.
  assert.equal(readInvoice(body.split("\n").filter(row => !row.startsWith("Расчётный счёт")).join("\n")), null);
  assert.deepEqual(invoiceStamp("abcd-12ef", new Date("2026-12-26T22:00:00Z")), { date: "27.12.2026", number: "20261227-12EF" });
});
