"use client";

import { StepHeading, stepChipClass } from "../StepHeading";
import type { ReactNode } from "react";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import type { PlaceType } from "../../types/builder";
import type { BirthdayBudgetGroup } from "../../../types/birthday";
import { BelarusianRubleIcon } from "@/components/icons/BelarusianRubleIcon";

const FORMATS: { key: PlaceType; title: string }[] = [
  { key: "HOME", title: "Дома" },
  { key: "VENUE", title: "В заведении" },
  { key: "OUTDOOR", title: "На природе" },
];

const BUDGETS: { key: BirthdayBudgetGroup; title: ReactNode }[] = [
  { key: "up300", title: <>до 300 <BelarusianRubleIcon size="text" /></> },
  { key: "300-600", title: <>300–600 <BelarusianRubleIcon size="text" /></> },
  { key: "600-1000", title: <>600–1000 <BelarusianRubleIcon size="text" /></> },
  { key: "1000plus", title: <>от 1000 <BelarusianRubleIcon size="text" /></> },
  { key: "unknown", title: "Неважно" },
];

interface Props {
  builder: BirthdayBuilderWithGate;
}

export function StepFormat({ builder }: Props) {
  const { state, setBasics, setPlaceType } = builder;
  const { placeType, budgetGroup, anyPlace } = state.quiz;

  return (
    <div>
      <StepHeading title="Где и за сколько?" lead="Покажем подходящие варианты, даже если цена немного отличается." />

      <div className="mt-6 flex max-w-[560px] flex-col gap-7">
        <div role="group" aria-label="Где празднуем">
          <h2 className="mb-3 t-section text-[#141210]">Где празднуем</h2>
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <button key={f.key} type="button" aria-pressed={placeType === f.key} onClick={() => setPlaceType(f.key)} className={stepChipClass(placeType === f.key)}>
                {f.title}
              </button>
            ))}
            <button type="button" aria-pressed={Boolean(anyPlace)} onClick={() => setBasics({ anyPlace: true })} className={stepChipClass(Boolean(anyPlace))}>
              Неважно
            </button>
          </div>
        </div>

        <div role="group" aria-label="Бюджет">
          <h2 className="mb-3 t-section text-[#141210]">Бюджет</h2>
          <div className="flex flex-wrap gap-2">
            {BUDGETS.map((b) => (
              <button key={b.key} type="button" aria-pressed={budgetGroup === b.key} onClick={() => setBasics({ budgetGroup: b.key })}
                className={`inline-flex items-center gap-1 ${stepChipClass(budgetGroup === b.key)}`}>
                {b.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
