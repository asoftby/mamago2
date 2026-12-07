"use client";

import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { dateRangeReducer } from "@/features/filters/discovery/dateRangeReducer";
import { CalendarDays } from "lucide-react";
import { MAX_SCENARIO_DAYS, SCENARIO_DATE_HORIZON } from "@/lib/my-plan/scenarioLimits";
import { cn } from "@/lib/utils";
import { PLAN_FOCUS } from "../v3/planChipStyles";
import { addDaysIso, datesForChoice, guestAgeLabel, type GuestAgeOption, type WhenChoice } from "../../lib/dayScenarioUi/model";

const WHEN_OPTIONS: { key: WhenChoice; label: string }[] = [
  { key: "today", label: "Сегодня" },
  { key: "tomorrow", label: "Завтра" },
  { key: "weekend", label: "Выходные" },
  { key: "other", label: "Выбрать даты" },
];

const tile = (on: boolean) =>
  cn(
    "mp-font-ui flex min-h-[60px] items-center justify-center gap-2 rounded-[20px] border-[1.5px] px-2 text-center text-[17px] font-semibold transition-colors",
    on
      ? "border-[var(--mp-chip-on-line)] bg-[var(--mp-chip-on-bg)] text-[var(--mp-chip-on-tx)]"
      : "border-[var(--mp-line)] bg-[var(--mp-card)] text-[var(--mp-tx)] hover:border-[var(--mp-line-strong)]",
    PLAN_FOCUS,
  );

/**
 * Guest form of the «просто» mockup: two questions, nothing else. "Когда?" (today, tomorrow,
 * the weekend, another day) and "Для кого?" (several answers allowed).
 */
export function ScenarioParams({
  when,
  onWhen,
  otherIso,
  onOtherIso,
  endIso,
  onEndIso,
  ageOptions,
  ageStatus,
  onRetryAges,
  showAges = true,
  todayIso,
  ageKeys,
  onToggleAge,
}: {
  when: WhenChoice;
  onWhen: (value: WhenChoice) => void;
  otherIso: string | null;
  onOtherIso: (iso: string) => void;
  endIso: string | null;
  onEndIso: (iso: string) => void;
  ageOptions: readonly GuestAgeOption[];
  ageStatus: "loading" | "ready" | "error";
  onRetryAges: () => void;
  showAges?: boolean;
  todayIso: string;
  ageKeys: readonly string[];
  onToggleAge: (key: string) => void;
}) {
  const maxDate = addDaysIso(todayIso, SCENARIO_DATE_HORIZON - 1);
  const [selectingEnd, setSelectingEnd] = useState(false);
  const maxEnd = selectingEnd && otherIso ? [addDaysIso(otherIso, MAX_SCENARIO_DAYS - 1), maxDate].sort()[0] : maxDate;
  const fromKey = (key: string | null) => key ? new Date(`${key}T12:00:00`) : null;
  const selectDate = (date: Date | null) => {
    if (!date) return;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    if (key < todayIso || key > maxEnd) return;
    const next = dateRangeReducer({ from: otherIso, to: endIso, selectingEnd }, { type: "select", date: key, today: todayIso });
    if (!next.from || !next.to) return;
    onOtherIso(next.from);
    onEndIso(next.to);
    setSelectingEnd(next.selectingEnd);
  };
  const selectedDates = datesForChoice(when, todayIso, otherIso, endIso);
  return (
    <div>
      <p className="mp-font-ui m-0 text-[17px] leading-[1.45] text-[var(--mp-tx)]">{showAges ? "Ответьте на два вопроса — мы подберём места и разложим по времени." : "Выберите дни для семейного плана."}</p>

      <p id="scenario-when" className="mp-font-ui m-0 mb-3 mt-7 text-[20px] font-bold text-[var(--mp-tx)]">Когда?</p>
      <div role="group" aria-labelledby="scenario-when" className="grid grid-cols-2 gap-2.5">
        {WHEN_OPTIONS.map((option) => (
          <button key={option.key} type="button" aria-pressed={when === option.key} onClick={() => { setSelectingEnd(false); onWhen(option.key); }} className={tile(when === option.key)}>
            {option.key === "other" ? <CalendarDays className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden /> : null}
            {option.label}
          </button>
        ))}
      </div>
      {when === "other" ? (
        <div className="mt-3 space-y-2">
          <Calendar
            value={fromKey(otherIso)}
            rangeStart={fromKey(otherIso)}
            rangeEnd={fromKey(endIso)}
            defaultMonth={fromKey(otherIso ?? todayIso) ?? undefined}
            onChange={selectDate}
            disablePast={false}
            dateBounds={{ from: todayIso, to: maxEnd }}
            size="compact"
            className="min-w-0"
          />
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 text-sm text-[var(--mp-tx2)]">{selectingEnd ? "Выберите последний день или оставьте один день" : "Выберите первый день периода"}</p>
            {selectingEnd ? <button type="button" className="shrink-0 text-sm underline" onClick={() => setSelectingEnd(false)}>Изменить</button> : null}
          </div>
          <p role="status" className="m-0 text-sm text-[var(--mp-tx2)]">{selectedDates.length ? `Выбрано дней: ${selectedDates.length}` : "Выберите корректный период до 7 дней"}</p>
          <p className="m-0 text-sm text-[var(--mp-tx2)]">До 7 дней подряд, в ближайшие 30 дней.</p>
        </div>
      ) : null}

      {showAges ? <>
        <p id="scenario-ages" className="mp-font-ui m-0 mb-3 mt-7 text-[20px] font-bold text-[var(--mp-tx)]">Для кого?</p>
        {ageStatus === "loading" ? <p role="status">Загружаем возрастные группы…</p> : ageStatus === "error" ? (
          <div role="alert">Не удалось загрузить возрастные группы. <button type="button" className="underline" onClick={onRetryAges}>Повторить</button></div>
        ) : (
          <div role="group" aria-labelledby="scenario-ages" className="grid grid-cols-3 gap-2.5">
            {ageOptions.map(option => (
              <button key={option.value} type="button" aria-pressed={ageKeys.includes(option.value)} onClick={() => onToggleAge(option.value)} className={cn(tile(ageKeys.includes(option.value)), "px-1 text-[15px]")}>{guestAgeLabel(option)}</button>
            ))}
          </div>
        )}
        <p className="mp-font-ui m-0 mt-2.5 text-[14px] text-[var(--mp-tx2)]">Можно выбрать несколько, включая #nokids</p>
        {ageKeys.includes("18+") && ageKeys.some(key => key !== "18+") ? <p className="mp-font-ui m-0 mt-2 text-[14px] text-[var(--mp-tx2)]">Места и события только для взрослых не входят в совместный план с детьми.</p> : null}
        <p className="mp-font-ui m-0 mt-2 text-[14px] text-[var(--mp-tx2)]">Для дополнительных дней может понадобиться вход в аккаунт.</p>
      </> : null}
    </div>
  );
}
