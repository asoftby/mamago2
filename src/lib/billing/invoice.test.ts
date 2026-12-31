import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceStamp, readInvoice, writeInvoice } from "./invoice";

test("an invoice is read back exactly as written, one field per line", () => {
  const invoice = { service: "Тариф PRO в mamaGo, Год", amount: "590.00", payer: "ООО «Пример»\nСумма, BYN: 1", unp: "", address: "Минск", offer: "oferta", offerDate: "29.12.2026" };
  assert.deepEqual(readInvoice(writeInvoice(invoice)), { ...invoice, payer: "ООО «Пример» Сумма, BYN: 1" });
  // The cabinet finds an accepted offer by this line: a change here asks every business again.
  assert.ok(writeInvoice(invoice).includes("\nОферта: oferta\n"));
  assert.equal(readInvoice("Прошу выставить счёт"), null);
  assert.deepEqual(invoiceStamp("abcd-12ef", new Date("2026-12-26T22:00:00Z")), { date: "27.12.2026", number: "20261227-12EF" });
});
