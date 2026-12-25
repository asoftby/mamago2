"use client";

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
      <span
        style={{
          fontFamily: "var(--font-mono, ui-monospace)",
          fontSize: 11,
          letterSpacing: ".14em",
          textTransform: "uppercase",
          color: "#C24E22",
        }}
      >
        ● Шаг 1 · сначала дата
      </span>

      <h1
        style={{
          fontFamily: "var(--font-sans, ui-sans-serif, system-ui, sans-serif)",
          fontWeight: 700,
          margin: "10px 0 0",
          fontSize: "clamp(30px, 3.4vw, 40px)",
          fontStyle: "normal",
          lineHeight: 0.98,
          letterSpacing: "-.025em",
          color: "#141210",
        }}
      >
        Когда{" "}
        планируете
        <br />
        праздник?
      </h1>

      <p
        style={{
          maxWidth: 560,
          marginTop: 10,
          fontSize: 16,
          lineHeight: 1.5,
          color: "#3A332B",
        }}
      >
        Выберите диапазон дат. Время подтвердит исполнитель.
      </p>

      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 560 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div aria-live="polite" style={{ fontSize: 14, color: from && !to ? "#C24E22" : "#3A332B" }}>
            {from && !to ? "Теперь выберите дату окончания"
              : from && to ? `Выбрано: ${fmtShort(from)} — ${fmtShort(to)}`
              : "Выберите дату начала, затем дату окончания"}
          </div>
          <button
            type="button"
            onClick={() => setRange({ from: wkFrom, to: wkTo })}
            style={{
              height: 36,
              padding: "0 14px",
              borderRadius: 99,
              background: isWeekendQuick ? "#141210" : "#FAF7F1",
              color: isWeekendQuick ? "#FAF7F1" : "#141210",
              border: `1px solid ${isWeekendQuick ? "#141210" : "rgba(20,18,16,.10)"}`,
              fontSize: 13,
              fontWeight: isWeekendQuick ? 600 : 500,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            Ближайшие выходные
          </button>
        </div>

        <RangeCalendar range={range} setRange={setRange} />
      </div>
    </div>
  );
}
