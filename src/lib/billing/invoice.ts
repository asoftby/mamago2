import type { Seller } from "./seller";

/**
 * An invoice is the first message of its request: written once by the server, with
 * everything it depends on. New bank details, prices or offer editions do not touch it.
 */
export const INVOICE_SUBJECT = "Счёт на ";

const LINES = {
  code: "Артикул",
  service: "Услуга",
  amount: "Сумма, BYN",
  payer: "Плательщик",
  unp: "УНП плательщика",
  address: "Адрес плательщика",
  offer: "Оферта",
  offerDate: "Редакция оферты",
} as const;

const SELLER_LINES = {
  name: "Получатель",
  unp: "УНП получателя",
  address: "Адрес получателя",
  bankAccount: "Расчётный счёт получателя",
  bankName: "Банк получателя",
  bankCode: "БИК банка получателя",
  email: "Почта получателя",
} as const satisfies Record<keyof Seller, string>;

/** `code` is the plan the invoice was issued for, or "advertising" for a balance top-up. */
export type Invoice = Record<keyof typeof LINES, string> & { seller: Seller };

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export function writeInvoice(invoice: Invoice) {
  return [
    ...(Object.keys(LINES) as (keyof typeof LINES)[]).map(key => `${LINES[key]}: ${oneLine(invoice[key])}`),
    ...(Object.keys(SELLER_LINES) as (keyof Seller)[]).map(key => `${SELLER_LINES[key]}: ${oneLine(invoice.seller[key])}`),
  ].join("\n");
}

/** Null for a text that is not a complete invoice, such as one issued before the snapshot existed. */
export function readInvoice(body: string): Invoice | null {
  const rows = body.split("\n");
  const value = (label: string) => rows.find(row => row.startsWith(label + ":"))?.slice(label.length + 1).trim() ?? "";
  const read = (lines: Record<string, string>) => Object.fromEntries(Object.entries(lines).map(([key, label]) => [key, value(label)]));
  const invoice = { ...read(LINES), seller: read(SELLER_LINES) } as Invoice;
  return invoice.code && invoice.service && invoice.amount && invoice.payer && invoice.seller.name && invoice.seller.bankAccount ? invoice : null;
}

export function invoiceStamp(id: string, createdAt: Date) {
  const date = createdAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" });
  return { date, number: `${date.split(".").reverse().join("")}-${id.slice(-4).toUpperCase()}` };
}
