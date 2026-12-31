import { z } from "zod";

const text = z.string().trim().min(1).max(300);
/** Bank requisites are typed with spaces and in any case. */
const code = (pattern: RegExp) => z.string().transform(value => value.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(pattern));

export const sellerSchema = z.object({
  name: text,
  unp: code(/^\d{9}$/),
  address: text,
  email: z.string().trim().email().max(200),
  bankAccount: code(/^BY\d{2}[A-Z0-9]{24}$/),
  bankName: text,
  bankCode: code(/^[A-Z0-9]{8}([A-Z0-9]{3})?$/),
});

export type Seller = z.infer<typeof sellerSchema>;

/** What the admin form starts with before the first save; the bank is typed by the owner. */
export const SELLER_DRAFT: Seller = {
  name: "ИП Шаповалов А.Е.",
  unp: "691868900",
  address: "Минская область, Слуцкий район, аг. Октябрь, ул. Советская, 25",
  email: "info@mamago.by",
  bankAccount: "",
  bankName: "",
  bankCode: "",
};
