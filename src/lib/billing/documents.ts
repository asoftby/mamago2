import { z } from "zod";

/** Seller data is a setting, so a change of the legal form needs no code change. */
export const sellerSchema = z.object({
  name: z.string().trim().min(2).max(250),
  unp: z.string().trim().regex(/^\d{9}$/),
  address: z.string().trim().min(5).max(500),
  bankName: z.string().trim().min(2).max(200),
  bankCode: z.string().trim().min(4).max(30),
  bankAccount: z.string().trim().min(8).max(64),
  email: z.email().max(200),
  phone: z.string().trim().min(5).max(50),
  /** Printed as is, for example the VAT exemption approved by the accountant. */
  taxNote: z.string().trim().min(3).max(300),
  paymentDays: z.number().int().min(1).max(60),
}).strict();
export type Seller = z.infer<typeof sellerSchema>;

export const buyerSchema = z.object({
  name: z.string().trim().min(2),
  unp: z.string().regex(/^\d{9}$/),
  address: z.string().trim().min(5),
  bankName: z.string(), bankCode: z.string(), bankAccount: z.string(), email: z.string(),
});
export type Buyer = z.infer<typeof buyerSchema>;

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** Buyer snapshot from the payer profile, or the requisites that are still missing. */
export function invoiceBuyer(profile: Record<string, unknown> | null | undefined): { buyer: Buyer | null; missing: string[] } {
  const buyer = {
    name: text(profile?.legalName), unp: text(profile?.unp), address: text(profile?.legalAddress),
    bankName: text(profile?.bankName), bankCode: text(profile?.bankCode), bankAccount: text(profile?.bankAccount),
    email: text(profile?.contactEmail),
  };
  const { shape } = buyerSchema;
  const missing = ([["name", "название"], ["unp", "УНП"], ["address", "юридический адрес"]] as const)
    .filter(([key]) => !shape[key].safeParse(buyer[key]).success).map(([, label]) => label);
  return { buyer: missing.length ? null : buyer, missing };
}

type Numbered = { year: number; sequence: number };
export const invoiceNumber = (item: Numbered) => `MG-${item.year}-${String(item.sequence).padStart(5, "0")}`;
export const actNumber = (item: Numbered) => `MG-A-${item.year}-${String(item.sequence).padStart(5, "0")}`;
export const serviceName = (interval: string) => `Доступ к mamaGo PRO на ${interval === "YEAR" ? "1 год" : "1 месяц"}`;
export const documentDate = (value: Date | string) =>
  new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Minsk", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
export const documentMoney = (amount: string) => `${amount.replace(".", ",")} BYN`;

export function invoiceStatus(item: { status: string; dueAt: Date | string }, now = new Date()) {
  if (item.status === "PAID") return "Оплачен";
  if (item.status === "CANCELLED") return "Отменён";
  return new Date(item.dueAt) < now ? "Срок оплаты истёк" : "Ожидает оплаты";
}
