import prisma from "@/lib/prisma";
import { sellerSchema, type Seller } from "@/lib/billing/seller";

/** The recipient of invoices, or null while it is incomplete: then no invoice is issued. */
export async function getSeller(): Promise<Seller | null> {
  const row = await prisma.billingSeller.findUnique({ where: { id: "singleton" } });
  const parsed = sellerSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}

export function saveSeller(data: Seller) {
  return prisma.billingSeller.upsert({ where: { id: "singleton" }, create: data, update: data });
}
