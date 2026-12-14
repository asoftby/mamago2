import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { AdminBillingPricingClient } from "@/components/admin/billing/AdminBillingPricingClient";
import { AdminProPriceEditor } from "@/components/admin/billing/AdminProPriceEditor";
import { PRO_PRICING_CODES } from "@/server/services/billing/adminProPricing.service";
import { getPlans } from "@/server/services/billing/billingPlans.service";
import {
  ensureDefaultBillingActionRates,
  getBusinessResolvedBillingActionPrices,
  listBillingActionRates,
} from "@/server/services/billing/billingActionRateResolver.service";

function serializeRate(rate: Awaited<ReturnType<typeof listBillingActionRates>>[number]) {
  return {
    id: rate.id,
    actionType: rate.actionType,
    scopeType: rate.scopeType,
    scopeId: rate.scopeId,
    pricingType: rate.pricingType,
    fixedAmount: rate.fixedAmount?.toNumber() ?? null,
    percentRate: rate.percentRate?.toNumber() ?? null,
    minimumAmount: rate.minimumAmount?.toNumber() ?? null,
    maximumAmount: rate.maximumAmount?.toNumber() ?? null,
    currency: rate.currency,
    isActive: rate.isActive,
    startsAt: rate.startsAt?.toISOString() ?? null,
    endsAt: rate.endsAt?.toISOString() ?? null,
    reason: rate.reason,
    createdById: rate.createdById,
    createdAt: rate.createdAt.toISOString(),
    updatedAt: rate.updatedAt.toISOString(),
  };
}

export default async function AdminBillingPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ businessId?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user || user.role !== "ADMIN") {
    redirect("/login");
  }

  await ensureDefaultBillingActionRates(user.id);

  const { businessId } = await searchParams;
  const [globalRates, businessRates, resolvedPrices, legacyPlans, businessContext] = await Promise.all([
    listBillingActionRates({
      scopeType: "GLOBAL",
      includeInactive: true,
    }),
    businessId
      ? listBillingActionRates({
          scopeType: "BUSINESS",
          scopeId: businessId,
          includeInactive: true,
        })
      : Promise.resolve([]),
    businessId
      ? getBusinessResolvedBillingActionPrices({ businessId })
      : Promise.resolve([]),
    getPlans(),
    businessId
      ? prisma.business.findUnique({
          where: { id: businessId },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
  ]);
  const proPlans = legacyPlans.filter(plan => PRO_PRICING_CODES.some(code => code === plan.code) && plan.currency === "BYN");
  const history = await prisma.adminAuditLog.findMany({
    where: { entityType: "PLAN", entityId: { in: proPlans.map(plan => plan.id) }, action: "PRO_PRICE_CHANGED" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    select: { id: true, entityId: true, before: true, after: true, reason: true, createdAt: true, actor: { select: { email: true } } },
  });
  const readPrice = (value: unknown) => value && typeof value === "object" && "price" in value && typeof value.price === "string" ? value.price : "—";
  type ResolvedPriceRow = (typeof resolvedPrices)[number];

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <AdminProPriceEditor plans={proPlans.map(plan => ({
        id: plan.id, code: plan.code, price: plan.price.toFixed(2),
        updatedAt: plan.updatedAt.toISOString(), isActive: plan.isActive,
      }))} />
      <section className="rounded-lg border border-gray-200 bg-white p-6 space-y-3">
        <h2 className="text-lg font-semibold">История изменения цен PRO</h2>
        <p className="text-sm text-gray-600">Последние 50 изменений.</p>
        {history.length === 0 && <p className="text-sm text-gray-600">Изменений пока нет.</p>}
        {history.map(entry => (
          <div key={entry.id} className="border-t pt-3 text-sm break-words">
            <p className="font-medium">{proPlans.find(plan => plan.id === entry.entityId)?.name}: {readPrice(entry.before)} → {readPrice(entry.after)} BYN</p>
            <p>{entry.reason}</p>
            <p className="text-gray-600">{entry.createdAt.toLocaleString("ru-RU", { timeZone: "Europe/Minsk" })} · {entry.actor?.email ?? "Удалённый администратор"}</p>
          </div>
        ))}
      </section>
      <AdminBillingPricingClient
        initialGlobalRates={globalRates.map(serializeRate)}
        initialBusinessRates={businessRates.map(serializeRate)}
        initialResolvedPrices={resolvedPrices.map((item: ResolvedPriceRow) => ({
          actionType: item.actionType,
          source: item.source,
          rule: item.rule ? serializeRate(item.rule) : null,
        }))}
        businessContext={businessContext}
        legacyPlans={legacyPlans.filter(plan => !proPlans.some(pro => pro.id === plan.id))}
      />
    </div>
  );
}
