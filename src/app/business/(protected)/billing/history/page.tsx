"use client";

import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { useEffect, useState } from "react";
import {
  formatDateTime,
  getTransactionStatusLabel,
  getTransactionTypeLabel,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/business/billing";
import { formatPrice } from "@/lib/formatters/format-price";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { cn } from "@/lib/utils";

type ApiTransaction = {
  id: string;
  occurredAt: string;
  type: string;
  status: string;
  amount: number;
  currency: string;
  publicDescription: string;
  referenceType: string;
  referenceId: string | null;
};

export default function BillingTransactionsPage() {
  const [transactions, setTransactions] = useState<
    Array<{
      id: string;
      date: string;
      type: TransactionType;
      description: string;
      amount: number;
      currency: string;
      status: TransactionStatus;
      paymentMethod?: string;
      relatedEntity?: {
        type: string;
        id: string;
        name: string;
      };
    }>
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    async function loadTransactions() {
      setIsLoading(true);
      setLoadError(null);

      try {
        const response = await fetch("/api/business/billing/transactions?limit=100", {
          cache: "no-store",
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Не удалось загрузить историю операций");
        }

        if (!isActive) return;

        setTransactions(
          (data.transactions as ApiTransaction[]).map((transaction) => ({
            id: transaction.id,
            date: transaction.occurredAt,
            type: mapApiTransactionType(transaction.type),
            description: transaction.publicDescription,
            amount: transaction.amount,
            currency: transaction.currency,
            status: mapApiTransactionStatus(transaction.status),
            paymentMethod: undefined,
            relatedEntity:
              transaction.referenceType !== "NONE" && transaction.referenceId
                ? {
                    type: transaction.referenceType,
                    id: transaction.referenceId,
                    name: transaction.referenceId,
                  }
                : undefined,
          })),
        );
      } catch (error) {
        console.error("Failed to load business billing history:", error);
        if (isActive) {
          setLoadError("Не удалось загрузить историю операций");
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    void loadTransactions();

    return () => {
      isActive = false;
    };
  }, []);

  return (
    <div>
      <BusinessSectionHeader title="История операций" />
      {isLoading ? (
        <p className="py-6 text-[14px] text-[#8a8179]">Загружаем…</p>
      ) : loadError ? (
        <p role="alert" className="py-6 text-[14px] text-[#9B1C31]">{loadError}</p>
      ) : transactions.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#8a8179]">Операций пока нет.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[#EFE9DF]">
          {transactions.map((transaction) => (
            <li key={transaction.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[16px] font-semibold text-[#141210]">{getTransactionTypeLabel(transaction.type)}</p>
                <p className="break-words text-[13px] text-[#6F675F]">{transaction.description}</p>
                <p className="text-[13px] text-[#8a8179]">
                  {formatDateTime(transaction.date)}
                  {transaction.status === "completed" ? null : <span className="text-[#C2410C]"> · {getTransactionStatusLabel(transaction.status)}</span>}
                </p>
              </div>
              <p className={cn("shrink-0 text-[16px] font-semibold tabular-nums", transaction.amount > 0 ? "text-[#1E7A46]" : "text-[#141210]")}>
                {transaction.amount > 0 ? "+" : "−"}{renderCurrencyText(formatPrice(Math.abs(transaction.amount), { hideZero: true }), { iconSize: "digit" })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function mapApiTransactionType(type: string): TransactionType {
  const mapping: Record<string, TransactionType> = {
    SUBSCRIPTION_CHARGE: "plan_renewal",
    SUBSCRIPTION_RENEWAL: "plan_renewal",
    DEPOSIT_TOPUP: "deposit_topup",
    LEAD_CHARGE: "lead_charge",
    PROMOTION_CHARGE: "promotion_charge",
    REFUND: "refund",
    MANUAL_ADJUSTMENT: "adjustment",
    CORRECTION: "adjustment",
  };

  return mapping[type] || "adjustment";
}

function mapApiTransactionStatus(status: string): TransactionStatus {
  const mapping: Record<string, TransactionStatus> = {
    SUCCEEDED: "completed",
    PENDING: "pending",
    FAILED: "failed",
    CANCELED: "failed",
  };

  return mapping[status] || "pending";
}
