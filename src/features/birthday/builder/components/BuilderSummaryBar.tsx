"use client";

import { BelarusianRubleIcon } from "@/components/icons/BelarusianRubleIcon";
import type { BirthdayBuilderState, BuilderStep } from "../types/builder";

const MONTHS_RU = [
  "январь","февраль","март","апрель","май","июнь",
  "июль","август","сентябрь","октябрь","ноябрь","декабрь",
];

function fmtDate(key: string | null): string | null {
  if (!key) return null;
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS_RU[m]?.slice(0, 3)}`;
}

const GUESTS_LABELS: Record<string, string> = {
  up5: "до 5",
  "5-10": "6–10",
  "10-15": "11–15",
  "15plus": "16+",
};

const BUDGET_LABELS: Record<string, string> = {
  up300: "до 300",
  "300-600": "300–600",
  "600-1000": "600–1000",
  "1000plus": "1000",
};

function ArrowRight({ c = "currentColor" }: { c?: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function ArrowLeft({ c = "currentColor" }: { c?: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

interface Props {
  state: BirthdayBuilderState;
  totalPrice: number;
  /** «От» only while some known price is a starting price. */
  priceIsFrom?: boolean;
  /** Services without a price: shown as «+ N по запросу», never as zero. */
  unknownCount?: number;
  overBudget: boolean;
  currentStep: BuilderStep;
  onBack: () => void;
  backDisabled?: boolean;
  onNext: () => void;
  canNext: boolean;
  nextLabel: string;
  showDone?: boolean;
}

export function BuilderSummaryBar({
  state,
  totalPrice,
  priceIsFrom = true,
  unknownCount = 0,
  overBudget,
  currentStep,
  onBack,
  backDisabled = false,
  onNext,
  canNext,
  nextLabel,
  showDone,
}: Props) {
  const { dateRangeFrom, dateRangeTo, partyForChild, guestsGroup, budgetGroup } = state.quiz;

  const showBack = currentStep !== "when";

  const dateText = dateRangeFrom
    ? `${fmtDate(dateRangeFrom)}${dateRangeTo ? ` — ${fmtDate(dateRangeTo)}` : ""}`
    : null;

  const parts: string[] = [];
  if (partyForChild) parts.push(`${partyForChild.name}`);
  if (guestsGroup) parts.push(`${GUESTS_LABELS[guestsGroup] ?? guestsGroup} детей`);

  return (
    <div
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 60,
        background: "#fff",
        borderTop: "1px solid rgba(20,18,16,.10)",
      }}
    >
      <div
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap", // phones: summary on its own row above the buttons
          padding: "12px 16px",
          minHeight: 64,
        }}
      >
        {/* Left: summary text */}
        <div
          style={{
            flex: "1 1 240px",
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            fontSize: 14,
            color: "#6F675F",
            overflow: "hidden",
          }}
        >
          {dateText ? (
            <span style={{ color: "#A84A22", fontWeight: 500 }}>{dateText}</span>
          ) : (
            <span style={{ color: "#A84A22", fontWeight: 500 }}>Выберите дату</span>
          )}

          {parts.map((p, i) => (
            <span key={i} style={{ display: "flex", gap: 8 }}>
              <span style={{ opacity: 0.4 }}>·</span>
              <span>{p}</span>
            </span>
          ))}

          {budgetGroup && BUDGET_LABELS[budgetGroup] && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ opacity: 0.4 }}>·</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, whiteSpace: "nowrap" }}>
                <span>{BUDGET_LABELS[budgetGroup]}</span>
                <BelarusianRubleIcon size="text" />
                {budgetGroup === "1000plus" && <span>и выше</span>}
              </span>
            </span>
          )}

          {totalPrice > 0 && (
            <span style={{ display: "flex", gap: 8 }}>
              <span style={{ opacity: 0.4 }}>·</span>
              <span
                style={{
                  color: overBudget ? "#D6342B" : "#141210",
                  fontWeight: overBudget ? 700 : 500,
                }}
              >
                {priceIsFrom ? "От " : ""}{Math.round(totalPrice)} <BelarusianRubleIcon />{unknownCount > 0 ? ` + ${unknownCount} по запросу` : ""}{overBudget ? " · превышен бюджет" : ""}
              </span>
            </span>
          )}
        </div>

        {/* Right: nav buttons */}
        <div style={{ display: "flex", gap: 10, flexShrink: 0, marginLeft: "auto" }}>
          {showBack && (
            <button type="button" onClick={onBack} disabled={backDisabled}
              className="inline-flex h-[52px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD] disabled:cursor-default disabled:opacity-50">
              <ArrowLeft /> Назад
            </button>
          )}

          {!showDone && (
            <button type="button" onClick={onNext} disabled={!canNext}
              className="inline-flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-6 text-[16px] font-semibold text-white disabled:cursor-default disabled:bg-[#ECE6DD] disabled:text-[#6F675F]">
              {nextLabel} <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
