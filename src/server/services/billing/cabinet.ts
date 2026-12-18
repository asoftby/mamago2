import prisma from "@/lib/prisma";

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
  const pro = sub && ["business_pro", "business_pro_yearly"].includes(sub.plan.code);
  return {
    name: pro ? "PRO" : sub?.plan.name ?? "FREE",
    validity: sub ? (sub.status === "TRIALING" ? "Пробный доступ до " : "Действует до ") +
      sub.currentPeriodEnd.toLocaleString("ru-BY", { timeZone: "Europe/Minsk", dateStyle: "long", timeStyle: "short" }) : null,
    action: pro && sub.status === "ACTIVE" ? "Продлить PRO" : "Подключить PRO",
  };
}

export async function proOffers() {
  const rows = await prisma.plan.findMany({
    where: { isActive: true, isVisible: true, currency: "BYN", price: { gt: 0 },
      OR: [{ code: "business_pro", interval: "MONTH" }, { code: "business_pro_yearly", interval: "YEAR" }] },
    select: { code: true, price: true, interval: true, description: true },
    orderBy: { code: "asc" },
  });
  return rows.map(p => ({ code: p.code, price: p.price.toFixed(2), description: p.description,
    period: p.interval === "YEAR" ? "Год" : "Месяц" }));
}
