"use client";

/** Блоки страницы занятия по макету: «Группа», «Когда», таймер, «Сколько стоит», «Преподаватели». */
import { useEffect, useState } from "react";
import { EventBlock } from "@/components/event-page/EventBlock";
import { ClockIcon } from "@/components/icons/solar";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { pluralize } from "@/lib/formatters/pluralize";
import { nextClassStarts, type ClassInfo, type ClassTariffInfo } from "@/lib/offer/classInfo";
import type { Teacher } from "@/lib/offers/classDetailsFields";
import { cn } from "@/lib/utils";

const TILE = "flex shrink-0 flex-col justify-center gap-[3px] rounded-[20px] px-4 text-left transition-colors";
const tone = (on: boolean) => (on ? "bg-primary text-white" : "bg-[#F6F1E9] text-[#141210]");

export function classStartLabel(start: Date, timezone: string) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ru-RU", { ...options, timeZone: timezone }).format(start);
  return { day: format({ weekday: "short", day: "numeric", month: "short" }).replace(/\.$/, ""), time: format({ hour: "2-digit", minute: "2-digit" }) };
}

/** Число из строки тарифа; «по договорённости» и т.п. — null. */
function amount(price: string): number | null {
  const value = Number(price.replace(/\s/g, "").replace(",", "."));
  return price.trim() && Number.isFinite(value) ? value : null;
}
const money = (price: string) => (amount(price) === null ? price : `${price.trim()} BYN`);

export type ClassPick = { groupId: string | null; start: Date | null };

export function ClassSchedule({ info, now, pick, onPick }: {
  info: ClassInfo;
  /** null до монтирования: даты зависят от часов посетителя. */
  now: Date | null;
  pick: ClassPick;
  onPick: (pick: ClassPick) => void;
}) {
  const starts = now ? nextClassStarts(info, pick.groupId, now) : [];
  const selected = starts.find((start) => start.getTime() === pick.start?.getTime()) ?? starts[0];
  return (
    <>
      {info.groups.length > 0 && (
        <EventBlock title="Группа">
          <div className="grid grid-cols-2 gap-2.5">
            {info.groups.map((group) => (
              <button key={group.id} type="button" aria-pressed={group.id === pick.groupId}
                onClick={() => onPick({ groupId: group.id, start: null })}
                className={cn(TILE, "min-h-[76px] py-2.5", tone(group.id === pick.groupId))}>
                <span className="text-[17px] font-semibold">{group.title}</span>
                {group.schedule && <span className="text-[14px] leading-[1.3]">{group.schedule}</span>}
                {group.age && <span className="text-[13px] leading-[1.3] opacity-80">{group.age}</span>}
              </button>
            ))}
          </div>
        </EventBlock>
      )}
      {selected && (
        <EventBlock title="Когда">
          <div className="-mx-6 flex gap-2.5 overflow-x-auto px-6 [scrollbar-width:none] lg:mx-0 lg:px-0">
            {starts.map((start) => {
              const label = classStartLabel(start, info.timezone);
              const on = start.getTime() === selected.getTime();
              return (
                <button key={start.toISOString()} type="button" aria-pressed={on}
                  onClick={() => onPick({ ...pick, start })} className={cn(TILE, "h-[72px] min-w-[116px]", tone(on))}>
                  <span className="text-[15px]">{label.day}</span>
                  <span className="text-[19px] font-semibold">{label.time}</span>
                </button>
              );
            })}
          </div>
          {info.durationMin ? (
            <p className="mt-3 flex items-center gap-2 text-[15px] text-[#5C544B]">
              <ClockIcon className="h-[18px] w-[18px]" />Продолжительность: {info.durationMin} мин
            </p>
          ) : null}
        </EventBlock>
      )}
      {selected && <ClassCountdown start={selected} timezone={info.timezone} />}
    </>
  );
}

function ClassCountdown({ start, timezone }: { start: Date; timezone: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.floor((start.getTime() - now) / 1000);
  if (left <= 0) return null;
  const units = [
    ["дней", Math.floor(left / 86400)], ["часов", Math.floor(left / 3600) % 24],
    ["минут", Math.floor(left / 60) % 60], ["секунд", left % 60],
  ] as const;
  const label = classStartLabel(start, timezone);
  return (
    <div role="timer" aria-label={`До занятия: ${label.day}, ${label.time}`} className="mt-4 rounded-[24px] bg-[#FFE8DC] p-4">
      <div className="flex items-center gap-2.5 text-[#A84A22]">
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
        <span className="flex-1 text-[15px] font-semibold">До ближайшего занятия</span>
        <span className="text-[14px]">{label.day}, {label.time}</span>
      </div>
      <div aria-hidden className="mt-3 grid grid-cols-4 gap-2">
        {units.map(([name, value]) => (
          <div key={name} className="flex flex-col items-center gap-0.5 rounded-2xl bg-white pb-2 pt-2.5">
            <span className="text-[28px] font-semibold leading-[34px] tabular-nums text-[#141210]">{String(value).padStart(2, "0")}</span>
            <span className="text-[12.5px] text-[#5C544B]">{name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function tariffNote(tariff: ClassTariffInfo) {
  return [
    tariff.visitsCount && tariff.visitsCount > 1 ? pluralize(tariff.visitsCount, ["занятие", "занятия", "занятий"]) : "",
    tariff.periodDays ? `на ${pluralize(tariff.periodDays, ["день", "дня", "дней"])}` : "",
  ].filter(Boolean).join(" · ");
}

/** «Сколько стоит» из тарифов выбранной группы. */
export function ClassPrice({ tariffs }: { tariffs: ClassTariffInfo[] }) {
  const priced = tariffs.filter((tariff) => tariff.price.trim());
  if (!priced.length) return null;
  const main = priced.find((tariff) => (tariff.visitsCount ?? 1) === 1) ?? priced[0];
  const bundle = priced.find((tariff) => (tariff.visitsCount ?? 1) > 1 && amount(tariff.price) !== null);
  const perVisit = bundle ? Math.round((amount(bundle.price)! / bundle.visitsCount!) * 100) / 100 : null;
  return (
    <EventBlock title="Сколько стоит">
      <div className="overflow-hidden rounded-[24px] border border-[#141210]/10">
        <div className="bg-[#F6F1E9] p-5">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[34px] font-semibold leading-tight tracking-[-0.03em]">{renderCurrencyText(money(main.price), { iconSize: "digit" })}</span>
            {main.unit && <span className="text-[15.5px] text-[#5C544B]">за {main.unit}</span>}
          </p>
          {main.title && <p className="m-0 mt-1.5 text-[15px] text-[#5C544B]">{main.title}</p>}
        </div>
        {priced.length > 1 && (
          <ul className="m-0 list-none px-5 py-1.5">
            {priced.filter((tariff) => tariff !== main).map((tariff) => (
              <li key={tariff.id} className="flex items-center justify-between gap-4 border-b border-[#141210]/10 py-3 last:border-0">
                <span className="min-w-0">
                  <span className="block text-[16.5px] font-medium leading-[1.3]">{tariff.title || tariff.unit}</span>
                  {tariffNote(tariff) && <span className="block text-[13.5px] text-[#5C544B]">{tariffNote(tariff)}</span>}
                </span>
                <span className="whitespace-nowrap text-[17px] font-semibold">{renderCurrencyText(money(tariff.price), { iconSize: "sm" })}</span>
              </li>
            ))}
          </ul>
        )}
        {perVisit !== null && (
          <div className="m-2 flex items-center justify-between gap-3 rounded-[18px] bg-[#FFE8DC] px-4 py-3.5 text-[#A84A22]">
            <span className="text-[15px] font-medium">Одно занятие по абонементу</span>
            <span className="whitespace-nowrap text-[19px] font-semibold">{renderCurrencyText(`${perVisit.toLocaleString("ru-RU")} BYN`, { iconSize: "sm" })}</span>
          </div>
        )}
      </div>
    </EventBlock>
  );
}

export function ClassTeachers({ teachers }: { teachers: Teacher[] }) {
  if (!teachers.length) return null;
  return (
    <EventBlock title="Преподаватели">
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {teachers.map((teacher, index) => (
          <li key={`${teacher.name}-${index}`} className="flex items-center gap-3">
            <span aria-hidden className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[#FFE8DC] text-[17px] font-semibold text-[#A84A22]">
              {teacher.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block text-[17px] font-medium">{teacher.name}</span>
              {teacher.about && <span className="block text-[15px] text-[#5C544B]">{teacher.about}</span>}
            </span>
          </li>
        ))}
      </ul>
    </EventBlock>
  );
}
