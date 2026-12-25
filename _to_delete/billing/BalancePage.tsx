import { InvoiceRequest } from "@/components/business/billing/InvoiceRequest";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { HeroBalanceCard } from "@/components/business/billing/HeroBalanceCard";
import { BalanceStats } from "@/components/business/billing/BalanceStats";
import { RecentTransactions } from "@/components/business/billing/RecentTransactions";

interface BalancePageProps {
  businessId: string;
  balance: {
    balance: number;
    lastTopUpDate: Date | null;
    lastTopUpAmount: number | null;
    monthlySpend: number;
    status: "ACTIVE" | "LOW_BALANCE" | "ZERO_BALANCE" | "SUSPENDED";
  };
  stats: {
    monthSpent: number;
    chargesCount: number;
    averageCharge: number;
    leadsCount: number;
    lastChargeDate: Date | null;
    lastChargeAmount: number | null;
  };
  transactions: Array<{
    id: string;
    type: string;
    typeLabel: string;
    status: "completed" | "pending" | "failed" | "refunded";
    amount: number;
    description: string;
    occurredAt: Date;
  }>;
}

export function BalancePage({
  businessId,
  balance,
  stats,
  transactions,
}: BalancePageProps) {
  const isLowBalance = balance.status === "LOW_BALANCE";

  return (
    <div className="space-y-6">
      <BusinessSectionHeader showBack={false}
        eyebrow="КАБИНЕТ"
        title="Рекламный баланс"
        description="Баланс хранится в BYN и не сгорает. Лиды, заявки и контакты бесплатны; средства списываются только после явного подтверждения Boost."
      />

      {/* Hero Balance Card */}
      <HeroBalanceCard
        balance={balance.balance}
        status={balance.status}
        isLowBalance={isLowBalance}
        lastTopUpDate={balance.lastTopUpDate || undefined}
        lastTopUpAmount={balance.lastTopUpAmount || undefined}
        monthlySpend={balance.monthlySpend}
      />

      {balance.status !== "SUSPENDED" && <InvoiceRequest businessId={businessId} />}

      {/* Balance Stats */}
      <BalanceStats
        monthSpent={stats.monthSpent}
        chargesCount={stats.chargesCount}
        averageCharge={stats.averageCharge}
        leadsCount={stats.leadsCount}
        lastChargeDate={stats.lastChargeDate}
        lastChargeAmount={stats.lastChargeAmount}
      />

      <div className="rounded-[24px] border border-[#ECE6DD] bg-white p-4 sm:p-6">
        <h3 className="text-lg font-semibold text-[#141210]">First-PROD правила</h3>
        <p className="mt-2 text-sm text-[#5C544B]">
          Базовое присутствие и MVP-объём публикаций сохраняются при нулевом балансе.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-[22px] border border-[#ECE6DD] bg-[#FBF8F4] p-4 text-sm text-[#3A342E]">
            <p className="font-semibold text-[#141210]">Бесплатно</p>
            <p className="mt-1">Лиды, заявки, контакты и базовые публикации.</p>
          </div>
          <div className="rounded-[22px] border border-[#ECE6DD] bg-[#FBF8F4] p-4 text-sm text-[#3A342E]">
            <p className="font-semibold text-[#141210]">Платно</p>
            <p className="mt-1">Только явная покупка Boost по цене, показанной перед подтверждением.</p>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <RecentTransactions transactions={transactions} />
    </div>
  );
}
