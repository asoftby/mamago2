import { type Buyer, type Seller, actNumber, documentDate, documentMoney, invoiceNumber, serviceName } from "./documents";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
const line = (value: string) => `<p>${escapeHtml(value)}</p>`;

export type PrintableInvoice = {
  year: number; sequence: number; interval: string; amount: string; status: string;
  issuedAt: Date; dueAt: Date; acceptedAt: Date; paidAt: Date | null; periodStart: Date | null; periodEnd: Date | null;
  seller: Seller; buyer: Buyer; offerNumber: number; offerPublishedAt: Date;
};

function page(title: string, body: string) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#222;background:#fff;max-width:760px;margin:0 auto;padding:24px}h1{font-size:20px}p{margin:6px 0;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin:20px 0}td,th{border:1px solid #999;padding:8px;text-align:left;overflow-wrap:anywhere}td:last-child,th:last-child{text-align:right;white-space:nowrap}
.hint{color:#666}.note{border:2px solid #a00000;color:#a00000;padding:8px 12px;font-weight:600}.paid{border-color:#166534;color:#166534}.text{white-space:pre-wrap;overflow-wrap:anywhere}.sign{margin-top:40px}
@media print{body{padding:0;max-width:none}.hint{display:none}tr{break-inside:avoid}}@page{size:A4;margin:16mm}
</style></head><body><p class="hint">Чтобы сохранить PDF, откройте печать браузера.</p><h1>${escapeHtml(title)}</h1>${body}</body></html>`;
}

function parties({ seller, buyer }: PrintableInvoice) {
  return line(`Исполнитель: ${seller.name}, УНП ${seller.unp}, ${seller.address}, ${seller.phone}, ${seller.email}`) +
    line(`Расчётный счёт: ${seller.bankAccount}, ${seller.bankName}, БИК ${seller.bankCode}`) +
    line(`Заказчик: ${buyer.name}, УНП ${buyer.unp}, ${buyer.address}${buyer.email ? `, ${buyer.email}` : ""}`) +
    (buyer.bankAccount && buyer.bankName ? line(`Расчётный счёт заказчика: ${buyer.bankAccount}, ${buyer.bankName}${buyer.bankCode ? `, БИК ${buyer.bankCode}` : ""}`) : "");
}

function service(invoice: PrintableInvoice, name: string) {
  const price = escapeHtml(documentMoney(invoice.amount));
  return `<table><thead><tr><th>Услуга</th><th>Количество</th><th>Стоимость</th></tr></thead><tbody><tr><td>${escapeHtml(name)}</td><td>1</td><td>${price}</td></tr></tbody></table>` +
    line(`Всего: ${documentMoney(invoice.amount)}. ${invoice.seller.taxNote}`);
}

const offerReference = (invoice: PrintableInvoice) =>
  `публичная оферта mamaGo, версия ${invoice.offerNumber} от ${documentDate(invoice.offerPublishedAt)}`;

export function renderInvoice(invoice: PrintableInvoice) {
  const number = invoiceNumber(invoice);
  return page(`Счёт № ${number} от ${documentDate(invoice.issuedAt)}`,
    (invoice.status === "CANCELLED" ? '<p class="note">Счёт отменён. Не оплачивайте его.</p>' : "") +
    (invoice.paidAt ? `<p class="note paid">Счёт оплачен ${documentDate(invoice.paidAt)}. Повторная оплата не нужна.</p>` : "") +
    parties(invoice) +
    line(`Основание: ${offerReference(invoice)}. Условия приняты ${documentDate(invoice.acceptedAt)} в кабинете mamaGo.`) +
    service(invoice, serviceName(invoice.interval)) +
    (invoice.status === "ISSUED" ? line(`Оплатить до ${documentDate(invoice.dueAt)}.`) : "") +
    line(`Назначение платежа: оплата по счёту № ${number} от ${documentDate(invoice.issuedAt)}, доступ к mamaGo PRO. ${invoice.seller.taxNote}`));
}

export function renderAct(invoice: PrintableInvoice, act: { year: number; sequence: number; issuedAt: Date }) {
  if (!invoice.periodStart || !invoice.periodEnd) throw new Error("ACT_WITHOUT_PERIOD");
  const period = `${documentDate(invoice.periodStart)} – ${documentDate(invoice.periodEnd)}`;
  return page(`Акт № ${actNumber(act)} от ${documentDate(act.issuedAt)}`,
    parties(invoice) +
    line(`Основание: ${offerReference(invoice)}, счёт № ${invoiceNumber(invoice)} от ${documentDate(invoice.issuedAt)}.`) +
    service(invoice, `${serviceName(invoice.interval)}, период ${period}`) +
    line("Услуги оказаны полностью. Акт составлен исполнителем единолично в соответствии с условиями оферты.") +
    `<p class="sign">${escapeHtml(invoice.seller.name)} ____________________</p>`);
}

export function renderOffer(offer: { number: number; publishedAt: Date; text: string }) {
  return page(`Публичная оферта mamaGo, версия ${offer.number} от ${documentDate(offer.publishedAt)}`,
    `<div class="text">${escapeHtml(offer.text)}</div>`);
}
