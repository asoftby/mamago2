"use client";

import { formatPrice } from "@/lib/formatters/format-price";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { BUSINESS_BILLING_HISTORY_HREF } from "@/lib/business/navigation";

interface Transaction {
  id: string;
  type: string;
  typeLabel: string;
  status: "completed" | "pending" | "failed" | "refunded";
  amount: number;
  description: string;
  occurredAt: Date;
}

interface RecentTransactionsProps {
  transactions: Transaction[];
}

const statusConfig = {
  completed: { label: "Успешно", className: "bg-green-100 text-green-700" },
  pending: { label: "В обработке", className: "bg-yellow-100 text-yellow-700" },
  failed: { label: "Ошибка", className: "bg-red-100 text-red-700" },
  refunded: { label: "Возвращено", className: "bg-[#F6F1E9] text-[#3A342E]" },
};

export function RecentTransactions({ transactions }: RecentTransactionsProps) {
  if (transactions.length === 0) {
    return (
      <div className="rounded-[24px] border border-[#ECE6DD] bg-white p-8 text-center">
        <p className="text-[#5C544B] mb-2">Операций пока нет</p>
        <p className="text-sm text-[#6F675F]">
          После пополнения баланса здесь появится история операций
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[24px] border border-[#ECE6DD] bg-white p-4 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-[#141210]">Последние операции</h3>
        <Link
          href={BUSINESS_BILLING_HISTORY_HREF}
          className="
            inline-flex items-center gap-1 text-sm font-medium text-brand
            hover:text-brand/80 transition-colors
          "
        >
          Все операции
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="space-y-3">
        {transactions.map((transaction) => {
          const statusInfo = statusConfig[transaction.status];

          return (
            <div
              key={transaction.id}
              className="
                flex min-w-0 flex-col gap-3 p-4 rounded-[22px] sm:flex-row sm:items-center sm:justify-between
                border border-[#ECE6DD] bg-[#FBF8F4]/50
                hover:bg-white hover:border-[#CFC8BF] transition-colors
              "
            >
              <div className="flex-1 min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="break-words text-sm font-medium text-[#141210]">
                    {transaction.typeLabel}
                  </span>
                  <span
                    className={`
                      inline-flex px-2 py-0.5 text-xs font-medium rounded-full
                      ${statusInfo.className}
                    `}
                  >
                    {statusInfo.label}
                  </span>
                </div>
                <p className="break-words text-sm text-[#5C544B]">{transaction.description}</p>
                <p className="text-xs text-[#6F675F] mt-1">
                  {format(transaction.occurredAt, "d MMMM yyyy, HH:mm", { locale: ru })}
                </p>
              </div>
              <div className="text-left sm:ml-4 sm:flex-shrink-0 sm:text-right">
                <p
                  className={`
                    text-lg font-bold
                    ${transaction.amount > 0 ? "text-green-600" : "text-[#141210]"}
                  `}
                >
                  {transaction.amount > 0 ? "+" : ""}
                  {formatPrice(Math.abs(transaction.amount), { hideZero: true })}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
