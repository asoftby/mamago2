"use client";

import { useState } from "react";
import { X, AlertTriangle } from "@/components/icons/solar";
import { formatPrice } from "@/lib/formatters/format-price";

interface Props {
  account: {
    id: string;
    businessId: string;
    depositBalance: number;
    creditLimit: number;
    currency: string;
    business: {
      name: string;
    };
  };
  onClose: () => void;
  onSuccess: () => void;
}

export function DebitModal({ account, onClose, onSuccess }: Props) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [allowNegative, setAllowNegative] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const availableBalance = account.depositBalance + account.creditLimit;
  const requestedAmount = parseFloat(amount) || 0;
  const isInsufficient = requestedAmount > availableBalance && !allowNegative;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/admin/billing/debit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: account.businessId,
          amount: parseFloat(amount),
          currency: "BYN",
          idempotencyKey,
          reason,
          note,
          allowNegative,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data.error === "Insufficient balance") {
          throw new Error(
            `Недостаточно средств. Доступно: ${formatPrice(data.availableBalance || 0, { hideZero: true })}, не хватает: ${formatPrice(data.shortfall || 0, { hideZero: true })}`
          );
        }
        throw new Error(data.error || "Failed to debit account");
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка при списании");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="t-section text-gray-900">Списать средства</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Business (readonly) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Бизнес
            </label>
            <input
              type="text"
              value={account.business.name}
              readOnly
              className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-700"
            />
          </div>

          {/* Current Balance (readonly) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Текущий баланс
            </label>
            <input
              type="text"
              value={formatPrice(account.depositBalance, { hideZero: true })}
              readOnly
              className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-700"
            />
            <p className="text-xs text-gray-500 mt-1">
              Доступно с кредитом: {formatPrice(availableBalance, { hideZero: true })}
            </p>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Сумма списания <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="50.00"
            />
            {isInsufficient && (
              <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                Недостаточно средств (не хватает {formatPrice(requestedAmount - availableBalance, { hideZero: true })})
              </p>
            )}
          </div>

          {/* Reason */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Причина списания <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="Ручное списание"
            />
          </div>

          {/* Internal Comment */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Внутренний комментарий
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="Дополнительная информация..."
            />
          </div>

          {/* Allow Negative */}
          <div className="flex items-start gap-2">
            <input
              type="checkbox"
              id="allowNegative"
              checked={allowNegative}
              onChange={(e) => setAllowNegative(e.target.checked)}
              className="mt-1"
            />
            <label htmlFor="allowNegative" className="text-sm text-gray-700">
              Разрешить отрицательный баланс (превысить кредитный лимит)
            </label>
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={loading || (isInsufficient && !allowNegative)}
              className="flex-1 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Списание..." : "Списать"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
