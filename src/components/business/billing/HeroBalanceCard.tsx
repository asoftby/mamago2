import { Wallet, AlertCircle } from "lucide-react";
import { formatPrice } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

interface HeroBalanceCardProps {
  balance: number;
  status: "ACTIVE" | "LOW_BALANCE" | "ZERO_BALANCE" | "SUSPENDED";
  isLowBalance: boolean;
  lastTopUpDate?: Date;
  lastTopUpAmount?: number;
  monthlySpend?: number;
}

export function HeroBalanceCard({
  balance,
  status,
  isLowBalance,
  lastTopUpDate,
  lastTopUpAmount,
  monthlySpend,
}: HeroBalanceCardProps) {
  const statusLabel =
    status === "SUSPENDED"
      ? "Приостановлено"
      : status === "ZERO_BALANCE"
        ? "Нулевой баланс"
        : status === "LOW_BALANCE"
          ? "Низкий баланс"
          : "Активен";

  return (
    <div
      className={`
        relative overflow-hidden rounded-[24px] border p-5 sm:p-8
        ${
          isLowBalance
            ? "border-orange-200 bg-gradient-to-br from-orange-50 to-white"
            : "border-green-200 bg-gradient-to-br from-green-50 to-white"
        }
      `}
    >
      {/* Low Balance Warning */}
      {isLowBalance && (
        <div className="mb-4 sm:absolute sm:right-4 sm:top-4 sm:mb-0">
          <div className="flex items-center gap-2 rounded-full bg-orange-100 px-3 py-1.5">
            <AlertCircle className="w-4 h-4 text-orange-600" />
            <span className="text-sm font-medium text-orange-900">Низкий баланс</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-6">
        <div className="flex-1">
          <div className="mb-4 flex min-w-0 items-center gap-3 sm:gap-4">
            <div
              className={`
                flex h-12 w-12 shrink-0 items-center justify-center rounded-[22px] sm:h-16 sm:w-16
                ${isLowBalance ? "bg-orange-200" : "bg-green-200"}
              `}
            >
              <Wallet
                className={`w-8 h-8 ${isLowBalance ? "text-orange-700" : "text-green-700"}`}
              />
            </div>
            <div>
              <p className="mb-1 text-sm font-medium text-[#5C544B]">Текущий баланс</p>
              <p
                className={`
                  break-words text-3xl font-bold tracking-tight sm:text-5xl
                  ${isLowBalance ? "text-orange-900" : "text-green-900"}
                `}
              >
                {renderCurrencyText(formatPrice(balance, { hideZero: true }), { iconSize: "sm" })}
              </p>
              <p className="mt-1 text-sm font-medium text-[#5C544B]">{statusLabel}</p>
            </div>
          </div>

          {/* Additional Info */}
          <div className="flex flex-wrap gap-4 text-sm text-[#5C544B]">
            {lastTopUpDate && (
              <div>
                <span className="text-[#6F675F]">Последнее пополнение:</span>{" "}
                <span className="font-medium">
                  {format(lastTopUpDate, "d MMMM yyyy", { locale: ru })}
                  {lastTopUpAmount && ` • ${formatPrice(lastTopUpAmount, { hideZero: true })}`}
                </span>
              </div>
            )}
            {monthlySpend !== undefined && monthlySpend > 0 && (
              <div>
                <span className="text-[#6F675F]">Расход за месяц:</span>{" "}
                <span className="font-medium">{formatPrice(monthlySpend, { hideZero: true })}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
