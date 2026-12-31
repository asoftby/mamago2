"use server";

import { invoicePayer } from "@/lib/billing/payer";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getCabinetOffer } from "@/server/billing/currentOffer";
import { getSeller } from "@/server/billing/seller";
import { getBusinessPayer } from "@/server/business/payerProfile";
import { billingOwner, proOffers } from "@/server/services/billing/cabinet";

/** Данные окна счёта — читаются только когда его открыли, не на каждый заход в профиль. */
export async function loadInvoiceContext() {
  const user = await getCurrentUser();
  const business = user ? await billingOwner(user.id) : null;
  if (!user || !business) return null;
  const [offers, { profile }, seller, terms, account] = await Promise.all([
    proOffers(), getBusinessPayer(user.id), getSeller(), getCabinetOffer(business.id),
    prisma.billingAccount.findUnique({ where: { businessId: business.id }, select: { status: true } }),
  ]);
  return { businessId: business.id, offers, payer: invoicePayer(profile), invoicing: Boolean(seller), terms, suspended: account?.status === "SUSPENDED" };
}
