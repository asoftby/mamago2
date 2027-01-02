"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { formatHHMM } from "@/lib/formatters/date";
import { dayOfMonth, weekdayShort } from "@/lib/date/dateKey";
import { ArrowLeftIcon, CalendarIcon } from "@/components/icons/solar";
import { Calendar } from "@/components/ui/calendar";
import { DateField } from "@/components/ui/date-field";
import { getLocalDateKey } from "@/lib/date/localDateKey";
import { detectPlanItemCategory } from "../../lib/planItemCategory";
import type { PlanItemWithActivity } from "../../types/event";
import { SELF_LABEL } from "@/lib/family/selfLabel";

export type PlanNewTaskPerson = { id: string; name: string; kind: "adult" | "child" };

const WD = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
type RepeatFrequency = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
type RepeatEnd = "NEVER" | "UNTIL" | "COUNT";

function weekdayOf(isoDate: string): number {
  const weekday = new Date(`${isoDate}T00:00:00.000Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function addDays(dateIso: string, n: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d! + n);
  return iso(dt.getFullYear(), dt.getMonth(), dt.getDate());
}
function longDay(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIME_CHIPS = ["10:00", "12:00", "15:00", "18:00"];
const REMIND_TIMED = [
  { minutes: 15, label: "За 15 минут" },
  { minutes: 60, label: "За час" },
  { minutes: 1440, label: "За день" },
];
const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const SECTION = "mb-2.5 text-[17px] font-semibold text-[#141210]";
const chip = (on: boolean) =>
  cn(
    "flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-[17px] text-[16px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] disabled:opacity-45",
    on ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]",
  );

/**
 * «Новое дело»: текст → день → время → для кого → напомнить → повторять.
 * Сохраняет через существующий POST /api/plan/manual (без разбора текста и тегов).
 * С `editItem` — перенос своей заметки или записи Telegram: та же форма,
 * предзаполненная, PATCH на endpoint соответствующего источника.
 */
export function PlanNewTaskScreen({
  todayIso,
  initialDate,
  people,
  editItem,
  showBack = true,
  onBack,
  onSaved,
}: {
  todayIso: string;
  initialDate: string;
  people: PlanNewTaskPerson[];
  /** Своя заметка или запись бота, которую переносят (режим редактирования). */
  editItem?: PlanItemWithActivity | null;
  /** false — окно само даёт крестик закрытия. */
  showBack?: boolean;
  onBack: () => void;
  onSaved: (date: string) => void;
}) {
  const tomorrowIso = useMemo(() => addDays(todayIso, 1), [todayIso]);
  /** Взрослый в профиле выводится как «Я» (как в «Мой план»), а не логином; остальные — по имени. */
  const firstAdultId = useMemo(() => people.find((p) => p.kind === "adult")?.id ?? null, [people]);
  const isMove = Boolean(editItem);
  const [text, setText] = useState(editItem?.title ?? "");
  const [day, setDay] = useState(initialDate);
  const [time, setTime] = useState(editItem?.startsAt ? formatHHMM(editItem.startsAt) : "");
  const [timed, setTimed] = useState(Boolean(editItem?.startsAt));
  const [ownTime, setOwnTime] = useState(Boolean(editItem?.startsAt) && !TIME_CHIPS.includes(time));
  /** "" = вся семья; иначе id персоны (ребёнок → childId, взрослый → assigneeUserId). */
  const [whoId, setWhoId] = useState<string>(editItem?.childId ?? editItem?.assigneeUserId ?? "");
  const savedLead = editItem?.startsAt && editItem.reminderEnabled ? (editItem.reminderLeadMinutes ?? null) : null;
  const isPreset = savedLead === null || REMIND_TIMED.some((option) => option.minutes === savedLead);
  const [presetLead, setPresetLead] = useState<number | null>(savedLead);
  const [ownRemind, setOwnRemind] = useState(!isPreset);
  const [remindAt, setRemindAt] = useState(
    !isPreset && editItem?.startsAt && savedLead! <= 1440
      ? clockOf((minutesOf(formatHHMM(editItem.startsAt)) - savedLead! + 1440) % 1440)
      : "",
  );
  const [leadTouched, setLeadTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [repeat, setRepeat] = useState<RepeatFrequency>("NONE");
  const [repeatEnd, setRepeatEnd] = useState<RepeatEnd>("NEVER");
  const [repeatUntil, setRepeatUntil] = useState(initialDate);
  const [repeatUntilTime, setRepeatUntilTime] = useState("");
  const [repeatCount] = useState("10");
  const [repeatDays, setRepeatDays] = useState<number[]>([weekdayOf(initialDate)]);
  // Keep a stable key if the network fails and the user retries.
  const recurrenceRequestKey = useRef<string | null>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  // Экран монтируется за краем обрезанной дорожки слайда: нативный autoFocus прокручивает её к полю
  // и форма съезжает влево, поэтому фокус ставим без прокрутки.
  useEffect(() => {
    if (isMove) return;
    textRef.current?.focus({ preventScroll: true });
  }, [isMove]);

  // Неделя вперёд; более дальний выбранный день добавляется своим чипом.
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(todayIso, i)), [todayIso]);
  const days = week.includes(day) ? week : [...week, day];
  const dayLabel = (value: string) =>
    value === todayIso ? "Сегодня"
    : value === tomorrowIso ? "Завтра"
    : week.includes(value) ? `${weekdayShort(value).toLowerCase().replace(/^./, (c) => c.toUpperCase())} ${dayOfMonth(value)}`
    : longDay(value);

  const timeValid = CLOCK.test(time);
  const pastToday = timed && timeValid && day === todayIso && time < new Date().toTimeString().slice(0, 5);
  // «Своё время»: напомнить в этот день в HH:MM, а если это не раньше начала — накануне.
  const ownLead = timeValid && CLOCK.test(remindAt)
    ? ((minutesOf(time) - minutesOf(remindAt) + 1440) % 1440 || 1440)
    : null;
  const lead = !timed ? null : ownRemind ? ownLead : presetLead;
  const customLeadValid = !timed || !ownRemind || ownLead !== null || (isMove && !leadTouched);
  const effectiveUntilDate = repeatEnd === "UNTIL" && repeatUntilTime && timed && timeValid && repeatUntilTime < time
    ? new Date(Date.parse(repeatUntil + "T00:00:00Z") - 86400000).toISOString().slice(0, 10)
    : repeatUntil;
  const repeatValid = repeat === "NONE" || Boolean(day &&
    (repeat !== "WEEKLY" || repeatDays.includes(weekdayOf(day))) &&
    (repeatEnd !== "UNTIL" || (effectiveUntilDate >= day && (!repeatUntilTime || CLOCK.test(repeatUntilTime)))) &&
    (repeatEnd !== "COUNT" || (/^[0-9]+$/.test(repeatCount) && Number(repeatCount) >= 1 && Number(repeatCount) <= 10000)));
  const can = Boolean(text.trim() && day && (!timed || timeValid) && customLeadValid && repeatValid);
  const when: "today" | "tomorrow" | "other" = day === todayIso ? "today" : day === tomorrowIso ? "tomorrow" : "other";
  const whenWord = when === "today" ? "сегодня" : when === "tomorrow" ? "завтра" : longDay(day);

  function pickTime(value: string | null) {
    setOwnTime(false);
    setTimed(value !== null);
    setTime(value ?? "");
  }

  function pickRemind(minutes: number | null) {
    setOwnRemind(false);
    setPresetLead(minutes);
    setLeadTouched(true);
  }

  function displayName(p: PlanNewTaskPerson): string {
    return p.id !== "" && p.id === firstAdultId ? SELF_LABEL : p.name;
  }

  async function submit() {
    if (!can || !day || saving) return;
    const who = people.find((p) => p.id === whoId) ?? null;
    setSaving(true);
    try {
      const fields = {
        title: text.trim(),
        date: day,
        startsAt: timed ? time : null,
        childId: who?.kind === "child" ? who.id : null,
        assigneeUserId: who?.kind === "adult" ? who.id : null,
        reminderEnabled: timed && lead !== null,
        reminderLeadMinutes: timed ? lead : null,
      };
      // Перенос: нетронутое напоминание (в т.ч. «по умолчанию», lead = null) не перезаписываем.
      const moveFields = editItem
        ? (() => {
            const { reminderEnabled, reminderLeadMinutes, ...rest } = fields;
            const keepReminder = timed && !leadTouched && Boolean(editItem.startsAt);
            const startChanged = !timed || time !== (editItem.startsAt ? formatHHMM(editItem.startsAt) : "");
            return {
              ...rest,
              ...(keepReminder ? {} : { reminderEnabled, reminderLeadMinutes }),
              // Старый конец не совпадёт с новым началом — сбрасываем.
              ...(editItem.endsAt && startChanged ? { endsAt: null } : {}),
            };
          })()
        : fields;
      const recurrence = repeat !== "NONE" && day ? {
        frequency: repeat,
        interval: 1,
        startDate: day,
        weekdays: repeat === "WEEKLY" ? [...repeatDays].sort((a, b) => a - b) : [],
        untilDate: repeatEnd === "UNTIL" ? effectiveUntilDate : null,
        maxOccurrences: repeatEnd === "COUNT" ? Number(repeatCount) : null,
      } : null;
      if (!editItem && recurrence && !recurrenceRequestKey.current) {
        recurrenceRequestKey.current = crypto.randomUUID().replaceAll("-", "");
      }
      const response = editItem
        ? await fetch(`/api/plan/${editItem.source === "TELEGRAM_FORWARD" ? "telegram" : "manual"}/${editItem.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              ...moveFields,
              expectedUpdatedAt: new Date(editItem.updatedAt ?? Date.now()).toISOString(),
            }),
          })
        : await fetch(recurrence ? "/api/plan/manual/recurring" : "/api/plan/manual", {
            method: "POST",
            headers: { "content-type": "application/json" },
            credentials: "include",
            body: JSON.stringify(recurrence ? {
              requestKey: recurrenceRequestKey.current,
              title: fields.title,
              startTime: fields.startsAt,
              childId: fields.childId,
              assigneeUserId: fields.assigneeUserId,
              reminderEnabled: fields.reminderEnabled,
              reminderLeadMinutes: fields.reminderLeadMinutes,
              recurrence,
            } : {
              ...fields,
              tags: [],
              category: detectPlanItemCategory(text.trim()),
            }),
          });
      if (editItem && response.status === 409) {
        // Заметку успели изменить — обновляем план и выходим, чтобы не повторять устаревшую версию.
        requestPlanRefetchForDate(editItem.date);
        toast.error("Заметка изменилась", { description: "Обновили план — попробуйте перенести ещё раз" });
        onBack();
        return;
      }
      if (!response.ok) throw new Error("save_failed");
      if (editItem) requestPlanRefetchForDate(editItem.date);
      requestPlanRefetchForDate(day);
      toast.success(
        `${isMove ? "Перенесли" : "Добавили"} на ${when === "other" ? longDay(day) : whenWord}`,
      );
      onSaved(day);
    } catch {
      toast.error(isMove ? "Не получилось перенести" : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  const field = "h-11 rounded-full bg-[#FFE8DC] px-4 text-[18px] font-semibold tabular-nums text-[#A84A22] outline-none";

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex shrink-0 items-center gap-2 px-6 pb-1 pr-16">
        {showBack ? (
          <button type="button" onClick={onBack} aria-label="Назад в план" className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
            <ArrowLeftIcon className="h-6 w-6" />
          </button>
        ) : null}
        <h2 className="m-0 text-[26px] font-semibold leading-tight tracking-tight text-[#141210]">{isMove ? "Перенести дело" : "Новое дело"}</h2>
      </div>
      <form
        data-plan-new-task-scroll
        onSubmit={(event) => { event.preventDefault(); void submit(); }}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-y-contain touch-pan-y px-6 pt-3"
      >
        <input
          ref={textRef}
          maxLength={160}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Что нужно сделать?"
          aria-label="Что нужно сделать"
          className="h-[60px] w-full rounded-[20px] border border-[#cfc8bf] bg-white px-5 text-[18px] text-[#141210] outline-none focus:border-[#EF8759]"
        />

        <div role="group" aria-label="День" className="-mx-6 flex gap-2 overflow-x-auto px-6 py-0.5 [scrollbar-width:none]">
          {days.map((value) => (
            <button key={value} type="button" aria-pressed={day === value} onClick={() => setDay(value)} className={chip(day === value)}>
              {dayLabel(value)}
            </button>
          ))}
          <button type="button" aria-label="Другой день" aria-expanded={calendarOpen} onClick={() => setCalendarOpen(!calendarOpen)} className={cn(chip(calendarOpen), "w-11 !px-0")}>
            <CalendarIcon className="h-5 w-5" />
          </button>
        </div>

        {calendarOpen ? (
          <Calendar
            value={new Date(`${day}T00:00:00`)}
            dateBounds={{ from: todayIso, to: "9999-12-31" }}
            onChange={(date) => {
              if (!date) return;
              setDay(getLocalDateKey(date));
              setCalendarOpen(false);
            }}
          />
        ) : null}

        <div>
          <h3 className={SECTION}>Время</h3>
          <div role="group" aria-label="Время" className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!timed} onClick={() => pickTime(null)} className={chip(!timed)}>Без времени</button>
            {TIME_CHIPS.map((value) => (
              <button key={value} type="button" aria-pressed={timed && !ownTime && time === value} onClick={() => pickTime(value)} className={chip(timed && !ownTime && time === value)}>{value}</button>
            ))}
            {ownTime ? (
              <input type="time" autoFocus={!isMove} aria-label="Время дела" value={time} onChange={(event) => setTime(event.target.value)} className={field} />
            ) : (
              <button type="button" onClick={() => { setOwnTime(true); setTimed(true); }} className={chip(false)}>Своё время</button>
            )}
          </div>
          {pastToday ? <p className="mt-2 text-[14px] text-[#5C544B]">Это время сегодня уже прошло — можно поставить на завтра.</p> : null}
        </div>

        {people.length > 1 ? (
          <div>
            <h3 className={SECTION}>Для кого</h3>
            {/* Все отмечены = вся семья; нажатие на имя оставляет только его, повторное — возвращает всех. */}
            <div role="group" aria-label="Для кого" className="flex flex-wrap gap-2">
              {people.map((p) => {
                const on = !whoId || whoId === p.id;
                return (
                  <button key={p.id} type="button" aria-pressed={on} onClick={() => setWhoId(whoId === p.id ? "" : p.id)} className={chip(on)}>
                    {displayName(p)}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div>
          <h3 className={SECTION}>Напомнить</h3>
          <div role="group" aria-label="Напомнить" className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={lead === null && !(timed && ownRemind)} onClick={() => pickRemind(null)} className={chip(lead === null && !(timed && ownRemind))}>Не надо</button>
            {REMIND_TIMED.map((option) => (
              <button key={option.minutes} type="button" disabled={!timed} aria-pressed={!ownRemind && lead === option.minutes} onClick={() => pickRemind(option.minutes)} className={chip(!ownRemind && lead === option.minutes)}>{option.label}</button>
            ))}
            {timed && ownRemind ? (
              <input type="time" aria-label="Время напоминания" value={remindAt} onChange={(event) => { setRemindAt(event.target.value); setLeadTouched(true); }} className={field} />
            ) : (
              <button type="button" disabled={!timed} onClick={() => { setOwnRemind(true); setLeadTouched(true); }} className={chip(false)}>Своё время</button>
            )}
          </div>
          {!timed ? <p className="mt-2 text-[14px] text-[#5C544B]">Укажите время, чтобы включить напоминание.</p> : null}
          {timed && ownRemind && ownLead !== null && timeValid && minutesOf(remindAt) >= minutesOf(time) ? (
            <p className="mt-2 text-[14px] text-[#5C544B]">Напомним накануне в {remindAt}.</p>
          ) : null}
        </div>

        {!isMove && (
          <div>
            <div className={SECTION}>Повторять</div>
            <div className="flex flex-wrap gap-2">
              {([
                ["NONE", "Никогда"],
                ["DAILY", "Каждый день"],
                ["WEEKLY", "Каждую неделю"],
                ["MONTHLY", "Каждый месяц"],
              ] as const).map(([value, name]) => (
                <button key={value} type="button" aria-pressed={repeat === value}
                  onClick={() => {
                    if (value === "WEEKLY" && day && !repeatDays.includes(weekdayOf(day))) setRepeatDays([weekdayOf(day)]);
                    setRepeat(value);
                  }}
                  className={chip(repeat === value)}>
                  {name}
                </button>
              ))}
            </div>
            {repeat === "WEEKLY" && (
              <>
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Дни недели">
                  {WD.map((name, index) => {
                    const value = index + 1;
                    const selected = repeatDays.includes(value);
                    return (
                      <button key={value} type="button" aria-pressed={selected}
                        onClick={() => setRepeatDays(days => selected ? days.filter(d => d !== value) : [...days, value])}
                        className={cn(chip(selected), "min-w-11 px-3")}>{name}</button>
                    );
                  })}
                </div>
                {!repeatValid && <p role="alert" className="mt-2 text-sm text-[#B3261E]">Выберите день начала и дни повторений.</p>}
              </>
            )}
            {repeat !== "NONE" && (
              <div className="mt-3 grid gap-2">
                <div className="grid gap-1.5 text-sm font-semibold">
                  Конец повтора (необязательно)
                  <DateField aria-label="Конец повтора" clearable min={day} value={repeatEnd === "UNTIL" ? repeatUntil : ""} placeholder="Без окончания"
                    onChange={(value) => {
                      setRepeatUntil(value);
                      setRepeatEnd(value ? "UNTIL" : "NEVER");
                    }} />
                </div>
                {repeatEnd === "UNTIL" && timed && (
                  <label className="grid gap-1.5 text-sm font-semibold">
                    Время окончания (необязательно)
                    <input type="time" value={repeatUntilTime} onChange={e => setRepeatUntilTime(e.target.value)}
                      className="min-h-11 rounded-xl border border-[#cfc8bf] bg-white px-3" />
                  </label>
                )}
                <p className="text-[12px] text-[#5C544B]">Если дата не указана, задача будет повторяться без ограничения. Время окончания ограничивает последний день повторения.</p>
                {!repeatValid && repeatEnd === "UNTIL" && <p role="alert" className="text-sm text-[#B3261E]">Конец повтора должен быть не раньше начала.</p>}
              </div>
            )}
          </div>
        )}

        <div className="sticky bottom-0 -mx-6 !mt-3 bg-white px-6 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="submit" disabled={!can || saving} className="flex h-[60px] w-full items-center justify-center rounded-full bg-[#EF8759] text-[17px] font-semibold text-white disabled:bg-[#8a8179]">
            {saving ? "Сохраняем…" : isMove ? "Перенести" : "Добавить в план"}
          </button>
        </div>
      </form>
    </div>
  );
}
