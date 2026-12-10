import { redirect } from "next/navigation";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";

const minskDateTime = new Intl.DateTimeFormat("ru-BY", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Minsk",
});

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingPlanPage() {
  if (process.env.NEXT_PUBLIC_BILLING_ENABLED !== "true") {
    redirect("/business/dashboard");
  }

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } } },
    select: { id: true },
  });
  if (!business) redirect("/business/dashboard");

  const now = new Date();
  const subscription = await prisma.subscription.findFirst({
    where: {
      billingAccount: { businessId: business.id },
      currentPeriodStart: { lte: now },
      currentPeriodEnd: { gt: now },
      status: { in: ["ACTIVE", "TRIALING"] },
      plan: { price: { gt: 0 } },
    },
    select: { status: true, currentPeriodEnd: true, plan: { select: { name: true } } },
    orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
  });

  return (
    <div className="space-y-6">
      <BusinessSectionHeader
        eyebrow="КАБИНЕТ"
        title="Тариф"
        description="Рекламный аванс и расходы доступны на вкладке «Баланс»."
      />
      <section className="rounded-2xl border bg-card p-6 text-card-foreground">
        <p className="text-sm text-muted-foreground">Текущий тариф</p>
        <h2 className="mt-1 text-xl font-semibold">{subscription?.plan.name ?? "FREE"}</h2>
        {subscription && (
          <p className="mt-2 text-sm text-muted-foreground">
            {subscription.status === "TRIALING" ? "Пробный доступ до " : "Оплачено до "}
            <time dateTime={subscription.currentPeriodEnd.toISOString()}>
              {minskDateTime.format(subscription.currentPeriodEnd)}
            </time>
          </p>
        )}
      </section>
    </div>
  );
}
