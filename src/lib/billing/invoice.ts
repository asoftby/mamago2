/**
 * An invoice is the first message of its request: written once by the server,
 * so the payer and the sum never change after the accountant has received it.
 */
export const INVOICE_SUBJECT = "Счёт на ";

const LINES = {
  service: "Услуга",
  amount: "Сумма, BYN",
  payer: "Плательщик",
  unp: "УНП плательщика",
  address: "Адрес плательщика",
  offer: "Оферта",
  offerDate: "Редакция оферты",
} as const;

export type Invoice = Record<keyof typeof LINES, string>;

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export function writeInvoice(invoice: Invoice) {
  return (Object.keys(LINES) as (keyof Invoice)[])
    .map(key => `${LINES[key]}: ${oneLine(invoice[key])}`)
    .join("\n");
}

export function readInvoice(body: string): Invoice | null {
  const rows = body.split("\n");
  const value = (label: string) => rows.find(row => row.startsWith(label + ":"))?.slice(label.length + 1).trim() ?? "";
  const invoice = Object.fromEntries(Object.entries(LINES).map(([key, label]) => [key, value(label)])) as Invoice;
  return invoice.service && invoice.amount && invoice.payer ? invoice : null;
}

export function invoiceStamp(id: string, createdAt: Date) {
  const date = createdAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" });
  return { date, number: `${date.split(".").reverse().join("")}-${id.slice(-4).toUpperCase()}` };
}
