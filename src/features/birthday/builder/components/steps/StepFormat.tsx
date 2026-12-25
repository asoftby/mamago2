"use client";

import { StepHeading, STEP_SECTION_TITLE } from "../StepHeading";
import type { ReactNode } from "react";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import type { PlaceType } from "../../types/builder";
import type { BirthdayBudgetGroup } from "../../../types/birthday";
import { BelarusianRubleIcon } from "@/components/icons/BelarusianRubleIcon";

const FORMATS: { key: PlaceType; icon: string; title: string; sub: string }[] = [
  { key: "HOME", icon: "🏠", title: "Дома", sub: "Уютно · услуги привезут к вам" },
  { key: "VENUE", icon: "🎪", title: "В заведении", sub: "Готовая площадка под ключ" },
  { key: "OUTDOOR", icon: "🌳", title: "На природе", sub: "Загородный формат" },
];

const BUDGETS: { key: BirthdayBudgetGroup; icon: string; title: ReactNode; sub: string }[] = [
  { key: "up300", icon: "💚", title: <span className="inline-flex items-center gap-[0.18em] whitespace-nowrap"><span>До 300</span><BelarusianRubleIcon size="text" /></span>, sub: "Рассмотрим варианты немного дороже" },
  { key: "300-600", icon: "💛", title: <span className="inline-flex items-center gap-[0.18em] whitespace-nowrap"><span>300–600</span><BelarusianRubleIcon size="text" /></span>, sub: "Допустим небольшое отклонение от бюджета" },
  { key: "600-1000", icon: "🧡", title: <span className="inline-flex items-center gap-[0.18em] whitespace-nowrap"><span>600–1000</span><BelarusianRubleIcon size="text" /></span>, sub: "Покажем варианты рядом с вашим бюджетом" },
  { key: "1000plus", icon: "💎", title: <span className="inline-flex items-center gap-[0.18em] whitespace-nowrap"><span>1000</span><span className="inline-flex items-center"><BelarusianRubleIcon size="text" /></span><span>и выше</span></span>, sub: "Бюджет без верхнего ограничения" },
];

function CheckIcon({ c = "#fff" }: { c?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function OptionRow({
  icon,
  title,
  sub,
  selected,
  onClick,
}: {
  icon: string;
  title: ReactNode;
  sub?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex min-h-[76px] w-full cursor-pointer items-center gap-4 rounded-[20px] border-2 px-[18px] py-3.5 text-left transition-colors ${selected ? "border-primary bg-white" : "border-transparent bg-[#F6F1E9] hover:bg-[#ECE6DD]"}`}
    >
      <span aria-hidden className="shrink-0 text-[24px] leading-none">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold text-[#141210]">{title}</span>
        {sub && <span className="mt-0.5 block text-[13px] text-[#5C544B]">{sub}</span>}
      </span>
      <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${selected ? "bg-primary" : "border-[1.5px] border-[#CFC8BF]"}`}>
        {selected && <CheckIcon />}
      </span>
    </button>
  );
}

interface Props {
  builder: BirthdayBuilderWithGate;
}

export function StepFormat({ builder }: Props) {
  const { state, setBasics, setPlaceType } = builder;
  const { placeType, budgetGroup } = state.quiz;

  return (
    <div>
      <StepHeading title="Где и за сколько?" />

      <div className="mt-6 grid items-start gap-7 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
        {/* Format */}
        <div>
          <span className={STEP_SECTION_TITLE}>Формат праздника</span>
          <p className="-mt-1.5 mb-3 text-[14px] leading-[1.4] text-[#5C544B]">Выберите удобное место для праздника. Остальное поможем организовать.</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {FORMATS.map((f) => (
              <OptionRow
                key={f.key}
                icon={f.icon}
                title={f.title}
                sub={f.sub}
                selected={placeType === f.key}
                onClick={() => setPlaceType(f.key)}
              />
            ))}
          </div>
        </div>

        {/* Budget */}
        <div>
          <span className={STEP_SECTION_TITLE}>Бюджет</span>
          <p className="-mt-1.5 mb-3 text-[14px] leading-[1.4] text-[#5C544B]">Укажите примерный бюджет. Покажем подходящие варианты, даже если стоимость немного отличается.</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {BUDGETS.map((b) => (
              <OptionRow
                key={b.key}
                icon={b.icon}
                title={b.title}
                sub={b.sub}
                selected={budgetGroup === b.key}
                onClick={() => setBasics({ budgetGroup: b.key })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
