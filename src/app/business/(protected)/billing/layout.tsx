import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { billingOwner } from "@/server/services/billing/cabinet";

import { BillingTabs } from "@/components/business/billing/BillingTabs";

export default async function BillingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user || !(await billingOwner(user.id))) redirect("/business/dashboard");
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-stone-950 tracking-tight">Тариф и оплата</h1>
        <p className="text-sm text-stone-600 mt-1">
          Подписка PRO и рекламный баланс
        </p>
      </div>

      {/* Tabs Navigation */}
      <BillingTabs />

      {/* Page Content */}
      <div className="px-6 pb-6">
        {children}
      </div>
    </div>
  );
}
