import React, { type CSSProperties } from "react";
import { HeartFilledIcon, HeartIcon, TicketIcon } from "@/components/icons/solar";
import { addDays, todayKey } from "@/lib/date/dateKey";
import { DayHeading, TimelineRow } from "./PlanTimeline";

/** Выдуманный пример выходных — только чтобы показать, как выглядит план. Помечен словом «Пример». */
const DAYS = [
  [
    { time: "11:00", title: "Спектакль для детей", who: "Вся семья" },
    { time: "16:00", title: "Мастер-класс по керамике", who: "Ребёнок" },
  ],
  [{ time: "13:00", title: "День рождения друга", who: "Не забыть подарок" }],
];

/** Сколько строк в примере — после них появляется всё, что ниже. */
const ROWS = DAYS.length + DAYS.flat().length;

/** Очередь сверху вниз продолжается и под примером: `appear(0)` — сразу после последней строки. */
export const appear = (index: number) => ({ className: APPEAR, style: step(ROWS + index) });

/** Ближайшая суббота (сегодня, если уже суббота). */
function nextSaturday(): string {
  const today = todayKey();
  return addDays(today, (6 - new Date(`${today}T12:00:00Z`).getUTCDay() + 7) % 7);
}

/** Один проход без повтора: строки появляются по очереди и остаются. */
const START = 1.3;
const step = (index: number): CSSProperties => ({ animationDelay: `${START + index * 0.45}s` });
const APPEAR = "animate-[mg-plan-step_0.5s_ease-out_backwards] motion-reduce:animate-none";

/** Неактивная анимация пустого плана: нажали на сердце — событие встало в план. */
export function PlanPreview() {
  const saturday = nextSaturday();
  let order = 0;
  return (
    <div aria-hidden className="pointer-events-none flex w-full select-none flex-col gap-4">
      <div className="flex items-center gap-3 rounded-[22px] border border-[#EEE7DC] p-2.5 animate-[mg-plan-step_0.5s_ease-out_backwards] motion-reduce:animate-none">
        <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#FFE7DB] text-[#B4471F]">
          <TicketIcon width={22} height={22} />
        </span>
        <span className="min-w-0 flex-1 text-[16px] font-semibold leading-snug text-[#141210]">{DAYS[0]![0]!.title}</span>
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] animate-[mg-plan-press_0.4s_ease-out_0.6s] motion-reduce:animate-none">
          <span className="absolute inset-0 rounded-full border-2 border-primary opacity-0 animate-[mg-plan-ring_0.8s_ease-out_0.8s] motion-reduce:animate-none" />
          <HeartIcon width={22} height={22} className="text-[#141210]" />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-[#F6F1E9] text-primary animate-[mg-plan-heart_0.4s_ease-out_0.75s_backwards] motion-reduce:animate-none">
            <HeartFilledIcon width={22} height={22} />
          </span>
        </span>
      </div>

      <div className="flex flex-col gap-1">
        {DAYS.map((items, day) => {
          const date = addDays(saturday, day);
          return (
            <React.Fragment key={date}>
              <div className={`${day ? "pt-3" : ""} ${APPEAR}`} style={step(order++)}>
                <DayHeading date={date}>
                  {day === 0 ? <span className="ml-auto rounded-full border border-[#E7DFD2] px-2.5 py-0.5 text-xs text-[#6B635A]">Пример</span> : null}
                </DayHeading>
              </div>
              {items.map(({ time, title, who }, index) => (
                <TimelineRow key={title} time={time} last={index === items.length - 1} className={APPEAR} style={step(order++)}>
                  <span className="text-[17px] font-semibold leading-6 text-[#141210]">{title}</span>
                  <span className="text-sm text-[#5C544B]">{who}</span>
                </TimelineRow>
              ))}
            </React.Fragment>
          );
        })}
      </div>
      <p className={`m-0 text-sm text-[#6B635A] ${APPEAR}`} style={step(ROWS)}>После регистрации: идеи, записи и напоминания.</p>
    </div>
  );
}
