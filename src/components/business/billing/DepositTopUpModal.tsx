"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { BYN_SYMBOL, formatPrice } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";

// ── Types ─────────────────────────────────────────────────────────────────────

interface DepositTopUpModalProps {
  balance: number;
  lowBalanceThreshold: number;
  promotionHref: string;
  onClose: () => void;
}

// ── Presets ───────────────────────────────────────────────────────────────────

const PRESETS = [
  { amount: 20 },
  { amount: 50, recommended: true },
  { amount: 100 },
];

// ── Modal ─────────────────────────────────────────────────────────────────────

export function DepositTopUpModal({ balance, onClose }: DepositTopUpModalProps) {
  const [selected, setSelected] = useState<number>(50);
  const [custom, setCustom] = useState("");
  const [isCustom, setIsCustom] = useState(false);

  const isEmpty = balance <= 0;
  const effectiveAmount = isCustom ? (parseFloat(custom) || 0) : selected;

  function handlePreset(amount: number) {
    setIsCustom(false);
    setSelected(amount);
  }

  const recommendedLabel = PRESETS.find((p) => p.amount === selected && !isCustom)?.recommended
    ? (
        <>
          {renderCurrencyText(formatPrice(selected, { hideZero: true }), { iconSize: "sm" })}{" "}
          — рекомендуем для старта
        </>
      )
    : null;

  return (
    <div
      className="biz-sheet fixed inset-0 z-50 flex items-end justify-center bg-black/40 lg:items-center"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex w-full flex-col rounded-t-[20px] bg-white shadow-2xl lg:max-w-[520px] lg:rounded-[20px] max-h-[90vh]">

        {/* ── Header (fixed) ── */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#ECE6DD] px-6 py-4">
          <p className="text-base font-semibold text-[#141210]">Пополнить баланс</p>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#8B837A] transition hover:bg-[#F6F1E9] hover:text-[#5C544B]"
          >
            ✕
          </button>
        </div>

        {/* ── Body (scrollable) ── */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Description */}
          <p className="text-sm text-[#6F675F]">
            Баланс используется для продвижения публикаций
          </p>

          {isEmpty && (
            <div className="rounded-[18px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              Продвижение остановлено
            </div>
          )}

          <div className="rounded-[22px] border border-blue-200 bg-blue-50 px-4 py-3">
            <p className="text-sm font-medium text-blue-900">
              Онлайн-пополнение скоро вернется
            </p>
            <p className="mt-1 text-sm text-blue-800">
              Пока что самостоятельное пополнение отключено. Для зачисления средств свяжитесь с менеджером mamaGo или support@mamago.by.
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-[#3A342E]">Рекомендованная сумма</p>

            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.amount}
                  type="button"
                  onClick={() => handlePreset(p.amount)}
                  className={cn(
                    "rounded-[22px] border py-3 text-sm font-semibold transition",
                    !isCustom && selected === p.amount
                      ? "border-[#CFC8BF] bg-[#F6F1E9] text-[#141210]"
                      : "border-[#ECE6DD] bg-white text-[#3A342E] hover:border-[#CFC8BF] hover:bg-[#FBF8F4]",
                  )}
                >
                  {renderCurrencyText(formatPrice(p.amount, { hideZero: true }), { iconSize: "sm" })}
                </button>
              ))}
            </div>

            <div
              className={cn(
                "flex items-center gap-2 rounded-[22px] border px-4 py-3 transition",
                isCustom ? "border-[#CFC8BF] bg-white shadow-sm" : "border-[#ECE6DD] bg-[#FBF8F4]",
              )}
            >
              <span className="text-sm text-[#8B837A]">
                {renderCurrencyText(BYN_SYMBOL, { iconSize: "sm" })}
              </span>
              <input
                type="number"
                min={1}
                placeholder="Своя сумма"
                value={custom}
                onFocus={() => setIsCustom(true)}
                onChange={(e) => setCustom(e.target.value)}
                className="flex-1 bg-transparent text-sm font-medium text-[#141210] outline-none placeholder:text-[#8B837A]"
              />
            </div>

            {recommendedLabel && (
              <p className="text-xs text-[#8B837A]">{recommendedLabel}</p>
            )}
          </div>
        </div>

        {/* ── Footer (fixed) ── */}
        <div className="shrink-0 border-t border-[#ECE6DD] px-6 py-4 space-y-2">
          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-[22px] bg-[#F6F1E9] py-3 text-sm font-semibold text-[#8B837A]"
          >
            {effectiveAmount > 0
              ? `Пополнение на ${formatPrice(effectiveAmount, { hideZero: true })} скоро будет доступно`
              : "Онлайн-пополнение скоро будет доступно"}
          </button>
          <p className="text-center text-xs text-[#8B837A]">
            До подключения payment provider пополнение выполняется только через менеджера.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-[22px] bg-[#0369A1] py-3 text-sm font-semibold text-white transition hover:bg-[#075985]"
          >
            Закрыть
          </button>
        </div>

      </div>
    </div>
  );
}
