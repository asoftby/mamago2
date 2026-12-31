"use client";

import { TrendingDown, Receipt, DollarSign, Calendar } from "@/components/icons/solar";
import type { LucideIcon } from "@/components/icons/solar";
import { formatPrice } from "@/lib/formatters/format-price";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  subtitle: string;
}

function StatCard({ icon: Icon, label, value, subtitle }: StatCardProps) {
  return (
    <div className="min-w-0 rounded-[22px] border border-[#ECE6DD] bg-white p-4 sm:p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[18px] bg-[#F6F1E9]">
          <Icon className="w-5 h-5 text-[#5C544B]" />
        </div>
        <p className="text-sm font-medium text-[#5C544B]">{label}</p>
      </div>
      <p className="mb-1 break-words text-lg font-bold text-[#141210] sm:t-page">{value}</p>
      <p className="text-xs text-[#6F675F]">{subtitle}</p>
    </div>
  );
}

interface BalanceStatsProps {
  monthSpent: number;
  chargesCount: number;
  averageCharge: number;
  leadsCount: number;
  lastChargeDate: Date | null;
  lastChargeAmount: number | null;
}

export function BalanceStats({
  monthSpent,
  chargesCount,
  averageCharge,
  leadsCount,
  lastChargeDate,
  lastChargeAmount,
}: BalanceStatsProps) {
  return (
    <div>
      <h3 className="t-card text-[#141210] mb-4">Статистика за месяц</h3>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={TrendingDown}
          label="Потрачено"
          value={formatPrice(monthSpent)}
          subtitle="В текущем месяце"
        />
        <StatCard
          icon={Receipt}
          label="Заявок"
          value={leadsCount.toString()}
          subtitle="За текущий месяц"
        />
        <StatCard
          icon={DollarSign}
          label="Средняя стоимость заявки"
          value={formatPrice(averageCharge)}
          subtitle={`${chargesCount} списаний за месяц`}
        />
        <StatCard
          icon={Calendar}
          label="Последнее списание"
          value={lastChargeAmount !== null ? formatPrice(lastChargeAmount) : "—"}
          subtitle={
            lastChargeDate
              ? format(lastChargeDate, "d MMMM", { locale: ru })
              : "Нет операций"
          }
        />
      </div>
    </div>
  );
}
