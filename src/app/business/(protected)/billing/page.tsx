import { InvoiceRequest } from "@/components/business/billing/InvoiceRequest";
import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdvertisingBalancePageData } from "@/server/services/billing/billingBalance.service";
import { BalancePage } from "./BalancePage";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { BusinessEmptyState } from "@/components/business/ui/BusinessEmptyState";
import { Wallet } from "lucide-react";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingBalancePage() {

  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  // Get user's business
  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } } },
    select: {
      id: true,
    },
  });

  if (!business) {
    redirect("/business/onboarding");
  }

  const data = await getAdvertisingBalancePageData(business.id);
  if (!data) {
    return (
      <div className="space-y-6">
        <BusinessSectionHeader
          eyebrow="КАБИНЕТ"
          title="Рекламный баланс"
          description="Рекламный баланс используется для продвижения публикаций."
        />
        <BusinessEmptyState
          icon={<Wallet className="h-7 w-7" />}
          title="Рекламный счёт ещё не открыт"
          description="Оставьте запрос на пополнение, чтобы открыть счёт."
        />
        <InvoiceRequest businessId={business.id} />
      </div>
    );
  }

  const { account, recentTransactions, lastTopUp, stats } = data;
  const balance = account.depositBalance.toNumber();
  const lowBalanceThreshold = account.lowBalanceThreshold.toNumber();
  const balanceData = {
    balance,
    lastTopUpDate: lastTopUp?.occurredAt || null,
    lastTopUpAmount: lastTopUp ? Math.abs(lastTopUp.amount.toNumber()) : null,
    monthlySpend: stats.monthSpent,
    status: (
      account.status === "SUSPENDED"
        ? "SUSPENDED"
        : balance <= 0
          ? "ZERO_BALANCE"
          : balance < lowBalanceThreshold
            ? "LOW_BALANCE"
            : "ACTIVE"
    ) as "ACTIVE" | "LOW_BALANCE" | "ZERO_BALANCE" | "SUSPENDED",
  };

  const transactionsData = recentTransactions.map((tx) => ({
    id: tx.id,
    type: tx.type,
    typeLabel: getTransactionTypeLabel(tx.type),
    status: mapTransactionStatus(tx.status),
    amount: tx.amount.toNumber(),
    description: tx.description,
    occurredAt: tx.occurredAt,
  }));

  return (
    <BalancePage
      businessId={business.id}
      balance={balanceData}
      stats={stats}
      transactions={transactionsData}
    />
  );
}

// Helper functions
function getTransactionTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    DEPOSIT_TOPUP: "Пополнение баланса",
    MANUAL_ADJUSTMENT: "Корректировка",
    PROMOTION_CHARGE: "Продвижение",
    SUBSCRIPTION_CHARGE: "Подписка",
    SUBSCRIPTION_RENEWAL: "Продление подписки",
    LEAD_CHARGE: "Лид",
    FEATURE_CHARGE: "Функция",
    CORRECTION: "Корректировка",
    REFUND: "Возврат",
    BONUS_CREDIT: "Бонус",
  };
  return labels[type] || type;
}

function mapTransactionStatus(
  status: string
): "completed" | "pending" | "failed" | "refunded" {
  const mapping: Record<string, "completed" | "pending" | "failed" | "refunded"> = {
    SUCCEEDED: "completed",
    PENDING: "pending",
    FAILED: "failed",
    CANCELED: "failed",
  };
  return mapping[status] || "pending";
}
