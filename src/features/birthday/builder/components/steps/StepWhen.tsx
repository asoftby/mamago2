"use client";

import { StepHeading, stepChipClass } from "../StepHeading";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import { RangeCalendar } from "../RangeCalendar";
import { minskCalendarToday } from "../../lib/partyDate";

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

  // The nearest Saturday and Sunday by the Minsk calendar, as range keys (zero-based month).
  const today = minskCalendarToday();
  const todayUtc = new Date(Date.UTC(today.y, today.m, today.d));
  const saturday = new Date(todayUtc);
  saturday.setUTCDate(todayUtc.getUTCDate() + ((6 - todayUtc.getUTCDay() + 7) % 7 || 7));
  const sunday = new Date(saturday);
  sunday.setUTCDate(saturday.getUTCDate() + 1);
  const wkFrom = `${saturday.getUTCFullYear()}-${saturday.getUTCMonth()}-${saturday.getUTCDate()}`;
  const wkTo = `${sunday.getUTCFullYear()}-${sunday.getUTCMonth()}-${sunday.getUTCDate()}`;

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
