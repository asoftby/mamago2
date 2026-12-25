"use client";

import { StepHeading, stepChipClass } from "../StepHeading";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import { RangeCalendar } from "../RangeCalendar";

const MONTHS_RU = [
  "январь","февраль","март","апрель","май","июнь",
  "июль","август","сентябрь","октябрь","ноябрь","декабрь",
];

function fmtShort(key: string | null): string | null {
  if (!key) return null;
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS_RU[m]?.slice(0, 3)}`;
}

interface Props {
  builder: BirthdayBuilderWithGate;
}

export function StepWhen({ builder }: Props) {
  const { state, setBasics } = builder;
  const from = state.quiz.dateRangeFrom;
  const to = state.quiz.dateRangeTo;

  const range = { from, to };
  const setRange = (r: { from: string | null; to: string | null }) => {
    setBasics({ dateRangeFrom: r.from, dateRangeTo: r.to });
  };

  const now = new Date();
  const nearestSat = new Date(now);
  nearestSat.setDate(now.getDate() + ((6 - now.getDay() + 7) % 7 || 7));
  const nearestSun = new Date(nearestSat);
  nearestSun.setDate(nearestSat.getDate() + 1);
  const wkFrom = `${nearestSat.getFullYear()}-${nearestSat.getMonth()}-${nearestSat.getDate()}`;
  const wkTo = `${nearestSun.getFullYear()}-${nearestSun.getMonth()}-${nearestSun.getDate()}`;

  const isWeekendQuick = from === wkFrom && to === wkTo;

  return (
    <div>
      <StepHeading title="Когда планируете праздник?" lead="Выберите дату или диапазон. Точное время уточним при оформлении, а свободно ли оно — подтвердит исполнитель." />

      <div className="mt-6 flex max-w-[560px] flex-col gap-4">
        <p role="status" className="m-0 rounded-[20px] bg-[#F6F1E9] px-[18px] py-3.5 text-[15px] text-[#141210]">
          {from && !to
            ? "Теперь выберите дату окончания диапазона"
            : from && to
              ? `Выбрано: ${fmtShort(from)} — ${fmtShort(to)}`
              : "Нажмите дату начала, затем дату окончания."}
        </p>

        <div>
          <button type="button" aria-pressed={isWeekendQuick} onClick={() => setRange({ from: wkFrom, to: wkTo })} className={stepChipClass(isWeekendQuick)}>
            Ближайшие выходные
          </button>
        </div>

        <RangeCalendar range={range} setRange={setRange} />
      </div>
    </div>
  );
}
