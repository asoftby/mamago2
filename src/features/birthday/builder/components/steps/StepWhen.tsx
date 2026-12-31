"use client";

import { StepHeading, stepChipClass } from "../StepHeading";
import type { BirthdayBuilderWithGate } from "../../hooks/useBirthdayBuilderWithGate";
import { RangeCalendar } from "../RangeCalendar";
import { formatPartyDates, minskCalendarToday } from "../../lib/partyDate";

const START_TIMES = ["10:00", "12:00", "14:00", "16:00", "18:00"];

/** Окончание по умолчанию: начало плюс длительность праздника; точное время уточняется в заявке. */
const endOf = (start: string, hours: number) =>
  `${String(Math.min(23, Number(start.slice(0, 2)) + hours)).padStart(2, "0")}:${start.slice(3)}`;

interface Props {
  builder: BirthdayBuilderWithGate;
}

export function StepWhen({ builder }: Props) {
  const { state, setBasics, setPartyPlanning } = builder;
  const { timeStart, selectedVenueBookingDurationHours: hours } = state.partyPlanning;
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
      <StepHeading title="Когда празднуем?" lead="Выберите день или несколько подряд. Свободно ли это время, подтвердит исполнитель." />

      <div className="mt-6 flex max-w-[560px] flex-col gap-4">
        <div>
          <button type="button" aria-pressed={isWeekendQuick} onClick={() => setRange({ from: wkFrom, to: wkTo })} className={stepChipClass(isWeekendQuick)}>
            Ближайшие выходные
          </button>
        </div>

        <RangeCalendar range={range} setRange={setRange} />
        {from && (
          <p role="status" className="m-0 text-sm text-[#6F675F]">
            {to && to !== from ? `Выбрано: ${formatPartyDates(from, to)}` : `Выбрано: ${formatPartyDates(from)}. Нажмите ещё день, чтобы взять период.`}
          </p>
        )}

        <div role="group" aria-label="Во сколько начать">
          <h2 className="mb-3 t-section text-[#141210]">Во сколько начать</h2>
          <div className="flex gap-2 overflow-x-auto">
            {[...START_TIMES, null].map((time) => (
              <button key={time ?? "any"} type="button" aria-pressed={timeStart === time} className={`shrink-0 ${stepChipClass(timeStart === time)}`}
                onClick={() => setPartyPlanning({ timeStart: time, timeEnd: time && endOf(time, hours) })}>
                {time ?? "Неважно"}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
