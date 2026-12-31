"use client";

import { useEffect, useState, type ReactNode } from "react";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { EventBlock } from "@/components/event-page/EventBlock";
import { BookingCountdown } from "@/components/offers/OfferHero";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import type { ClassCard, ClassCardGroup } from "@/lib/offers/classCard";
import { classGroupFitsAge } from "@/lib/offers/classChildFit";
import { formatClassAges, pluralRu } from "@/lib/offers/classDisplay";
import { classSlotStart } from "@/lib/offers/classSlotLabel";
import type { ClassSlot } from "@/lib/offers/classUpcoming";
import { cn } from "@/lib/utils";
import { ClassSlotChips } from "./ClassSlotChips";
import { ClassTariffRow } from "./ClassGroups";
import { TeacherAvatar } from "./TeacherAvatar";

type Child = { name: string | null; age: number | null };
const AGES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const SHOWN_SLOTS = 3;
const years = (age: number) => pluralRu(age, "год", "года", "лет");

/** Дети вошедшего родителя; гостю запрос не отправляем. */
function useFamilyChildren(): Child[] {
  const { isAuthenticated } = useAuthMe();
  const [children, setChildren] = useState<Child[]>([]);
  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    void fetch("/api/public/bookings/camp-shift/prefill", { signal: controller.signal, credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { children?: Child[] };
        if (!controller.signal.aborted) setChildren(data.children ?? []);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [isAuthenticated]);
  return children;
}

/**
 * Всё для решения о записи прямо на странице: кому подходит, группа, ближайшие дни,
 * цены и преподаватели выбранной группы.
 */
export function ClassDecision({ card, groupId, onGroupChange, slot, onSlotChange, renderCta }: {
  card: ClassCard;
  /** `null`, пока родитель сам не выбрал группу. */
  groupId: string | null;
  onGroupChange: (id: string) => void;
  slot: ClassSlot | null;
  onSlotChange: (slot: ClassSlot) => void;
  renderCta: (group: ClassCardGroup) => ReactNode;
}) {
  const family = useFamilyChildren();
  const [guestAge, setGuestAge] = useState<number | null>(null);
  const [agesOpen, setAgesOpen] = useState(false);

  const known = family.find((child) => child.age !== null && card.groups.some((group) => classGroupFitsAge(group, child.age!)))
    ?? family.find((child) => child.age !== null);
  const age = guestAge ?? known?.age ?? null;
  const fitting = age === null ? null : card.groups.find((group) => classGroupFitsAge(group, age)) ?? null;
  const group = card.groups.find((item) => item.id === groupId) ?? fitting ?? card.groups[0];
  // Пока родитель не трогал выбор, страница и окно записи показывают одну и ту же группу.
  const shownId = group?.id;
  useEffect(() => {
    if (shownId !== undefined && shownId !== groupId) onGroupChange(shownId);
  }, [shownId, groupId, onGroupChange]);
  if (!group) return null;

  const slots = group.upcoming.slice(0, SHOWN_SLOTS);
  const selected = slots.find((item) => slot && item.date === slot.date && item.time === slot.time) ?? slots[0] ?? null;
  const fits = age !== null && group.ageGroups.length > 0 ? classGroupFitsAge(group, age) : null;
  const who = guestAge === null && known?.name ? `${known.name}, ${years(known.age!)}` : age !== null ? years(age) : "";
  const askAge = age === null && card.groups.some((item) => item.ageGroups.length > 0 && !item.adultOnly);
  const facts = group.facts.filter((fact) => fact.label !== "Возраст" && fact.label !== "Когда");
  const trial = group.tariffs.some((tariff) => tariff.freeTrial);

  return (
    <div data-testid="class-decision">
      {fits !== null ? (
        <p className={cn("mt-4 text-[16px] font-medium", fits ? "text-[#1B7A50]" : "text-[#8A4B00]")}>
          {who}: {fits ? "эта группа подходит по возрасту" : `эта группа ${formatClassAges(group.ageGroups)}`}
        </p>
      ) : null}
      {askAge ? (
        <div className="mt-4">
          <button type="button" aria-expanded={agesOpen} onClick={() => setAgesOpen((open) => !open)}
            className="min-h-11 text-[15.5px] font-medium text-[#A84A22]">
            Подойдёт ли моему ребёнку?
          </button>
          {agesOpen ? (
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Возраст ребёнка">
              {AGES.map((value) => (
                <button key={value} type="button" aria-label={years(value)} onClick={() => setGuestAge(value)}
                  className="h-11 w-11 rounded-full bg-[#F6F1E9] text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]">
                  {value}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {card.groups.length > 1 ? (
        <EventBlock title="Группа">
          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Группа">
            {card.groups.map((item) => {
              const active = item.id === group.id;
              return (
                <button key={item.id} type="button" aria-pressed={active} onClick={() => onGroupChange(item.id)}
                  className={cn("rounded-[20px] px-4 py-3 text-left transition-colors",
                    active ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]")}>
                  <span className="block text-[16px] font-semibold">
                    {item.ageGroups.length ? formatClassAges(item.ageGroups) : item.title}
                  </span>
                  <span className="block text-[14px]">{item.schedule || item.title}</span>
                </button>
              );
            })}
          </div>
        </EventBlock>
      ) : null}

      {selected ? (
        <EventBlock title="Когда">
          <ClassSlotChips slots={slots} value={selected} onChange={onSlotChange} />
          {group.durationMin ? (
            <p className="mt-3 text-[15px] text-[#5C544B]">Продолжительность: {pluralRu(group.durationMin, "минута", "минуты", "минут")}</p>
          ) : null}
          <div className="mt-4">
            <p className="mb-2 text-[14px] font-medium text-[#6F675F]">{trial ? "До пробного занятия" : "До занятия"}</p>
            <BookingCountdown key={classSlotStart(selected)} until={classSlotStart(selected)} />
          </div>
        </EventBlock>
      ) : group.schedule ? (
        <EventBlock title="Когда"><p className="text-[17px] font-medium text-[#141210]">{group.schedule}</p></EventBlock>
      ) : null}

      {group.tariffs.length > 0 || group.priceFrom ? (
        <EventBlock title="Сколько стоит">
          {group.priceFrom ? (
            <p className="mb-3 text-[34px] font-semibold leading-tight tracking-[-0.03em] text-[#141210]">
              {renderCurrencyText(group.priceFrom, { iconSize: "digit" })}
            </p>
          ) : null}
          {group.tariffs.length > 0 ? (
            <ul className="space-y-2">{group.tariffs.map((tariff) => <ClassTariffRow key={tariff.id} {...tariff} />)}</ul>
          ) : null}
          <div className="mt-4 hidden lg:block">{renderCta(group)}</div>
        </EventBlock>
      ) : null}

      {group.teachers.length > 0 ? (
        <EventBlock title={group.teachers.length > 1 ? "Преподаватели" : "Преподаватель"}>
          <ul className="space-y-3">
            {group.teachers.map((teacher) => (
              <li key={teacher.id} className="flex items-center gap-3">
                <TeacherAvatar name={teacher.name} photoUrl={teacher.photoUrl} className="h-[52px] w-[52px]" />
                <div className="min-w-0">
                  <p className="break-words text-[17px] font-semibold text-[#141210]">{teacher.name}</p>
                  {teacher.details ? <p className="break-words text-[14px] text-[#5C544B]">{teacher.details}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </EventBlock>
      ) : null}

      {facts.length > 0 ? (
        <EventBlock title="Полезно знать">
          <dl className="m-0">
            {facts.map((fact) => (
              <div key={fact.label} className="flex items-baseline justify-between gap-4 border-b border-[#ECE6DD] py-3 text-[15px]">
                <dt className="shrink-0 text-[#6F675F]">{fact.label}</dt>
                <dd className="m-0 min-w-0 break-words text-right font-medium">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </EventBlock>
      ) : null}
    </div>
  );
}
