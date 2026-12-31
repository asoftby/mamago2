import prisma from "@/lib/prisma";
import { PRO_PLAN_CODES, PRO_SALE_CODES, proTerm } from "@/lib/billing/proTerms";

export async function billingOwner(userId: string) {
  return prisma.business.findUnique({
    where: { ownerUserId: userId, verificationStatus: "APPROVED", operationalStatus: "ACTIVE",
      members: { some: { userId, role: "OWNER", isActive: true } } },
    select: { id: true },
  });
}

export async function currentPlan(businessId: string, now = new Date()) {
  const sub = await prisma.subscription.findFirst({
    where: { billingAccount: { businessId }, currentPeriodStart: { lte: now },
      currentPeriodEnd: { gt: now }, status: { in: ["ACTIVE", "TRIALING"] } },
    select: { status: true, currentPeriodEnd: true, plan: { select: { name: true, code: true } } },
    orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
  });
  const pro = sub && PRO_PLAN_CODES.includes(sub.plan.code);
  return {
    name: pro ? "PRO" : sub?.plan.name ?? "FREE",
    validity: sub ? (sub.status === "TRIALING" ? "Пробный доступ до " : "Действует до ") +
      sub.currentPeriodEnd.toLocaleString("ru-BY", { timeZone: "Europe/Minsk", dateStyle: "long", timeStyle: "short" }) : null,
    action: pro && sub.status === "ACTIVE" ? "Продлить PRO" : "Подключить PRO",
  };
}

export async function proOffers() {
  const rows = await prisma.plan.findMany({
    where: { code: { in: PRO_SALE_CODES }, isActive: true, isVisible: true, currency: "BYN", price: { gt: 0 } },
    select: { code: true, price: true, description: true },
    orderBy: { code: "desc" },
  });
  return rows.map(p => ({ code: p.code, price: p.price.toFixed(2), description: p.description,
    period: proTerm(p.code)!.period }));
}
