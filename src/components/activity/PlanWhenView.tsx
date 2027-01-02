"use client";

import * as React from "react";
import { BellIcon, HeartFilledIcon, HeartIcon } from "@/components/icons/solar";
import { ActivityTicketCard, type ActivityTicketSource } from "@/components/activity/ActivityTicketCard";
import { fmtDateChip } from "@/components/save-flow/dateFormat";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { personaName } from "@/features/city-home/lib/homeFamily";
import { getPlanReminderLabel, parsePlanDateTimeInTz } from "@/lib/plan/getPlanReminderLabel";
import { BODY, DayTiles, HEADING, LABEL, PILL, PRIMARY, QUIET, choice, dayName } from "@/components/activity/sheetUi";
import { cn } from "@/lib/utils";
import { SELF_LABEL } from "@/lib/family/selfLabel";

export type PlanSession = { id: string; time: string; title?: string };

/** Кто шёл в прошлый раз: с этими отметками окно и открывается. В первый раз — без отметок. */
const LAST_ATTENDEES = "mamago:lastAttendees";

function readLastAttendees(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LAST_ATTENDEES) ?? "[]");
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeLastAttendees(ids: string[]) {
  try {
    localStorage.setItem(LAST_ATTENDEES, JSON.stringify(ids));
  } catch {
    // Не запомнили — в следующий раз просто никто не отмечен.
  }
}

export type PlanWhenViewProps = {
  title: string;
  ticket?: ActivityTicketSource;
  /** Доступные будущие даты, YYYY-MM-DD по возрастанию. */
  options: string[];
  /** Не передано — у записи нет сеансов вовсе (место, маршрут). */
  sessionsByDate?: Record<string, PlanSession[]>;
  initialDateISO?: string | null;
  moveMode?: boolean;
  inPlan?: boolean;
  isIdea?: boolean;
  collectionLink?: { title: string; href: string } | null;
  /** `attendeeIds` не задан, когда выбирать некого: тогда берётся общий выбор семьи. */
  onConfirm: (iso: string, sessionId: string | null, attendeeIds?: string[], time?: string) => void;
  onIdea?: () => void;
  onBirthday?: () => void;
  onRemoveIdea?: () => void;
  onRemovePlan?: () => void;
};

export function PlanWhenView({
  title, ticket, options, sessionsByDate, initialDateISO, moveMode = false, inPlan = false, isIdea = false,
  collectionLink, onConfirm, onIdea, onBirthday, onRemoveIdea, onRemovePlan,
}: PlanWhenViewProps) {
  const family = useFamilyPersona();
  const onlySession = (iso: string | null) => {
    const sessions = iso ? sessionsByDate?.[iso] : undefined;
    return sessions?.length === 1 ? sessions[0]!.id : null;
  };
  const initial = initialDateISO && options.includes(initialDateISO) ? initialDateISO : options.length === 1 ? options[0]! : null;
  const [day, setDay] = React.useState<string | null>(initial);
  const [sessionId, setSessionId] = React.useState<string | null>(() => onlySession(initial));
  // Кто идёт — только про эту запись: общий выбор «Для кого ищем» не меняется.
  const [attendees, setAttendees] = React.useState(readLastAttendees);
  // Перенос меняет только день: состав записи остаётся прежним, спрашивать его незачем.
  const people = !moveMode && family?.menuUser && !family.loading && family.personas.length > 1 ? family.personas : [];
  const going = attendees.filter((id) => people.some((p) => p.id === id));

  const pickDay = (iso: string) => {
    setDay(iso);
    setSessionId(onlySession(iso));
  };

  const sessions = day && sessionsByDate ? sessionsByDate[day] ?? [] : [];
  const session = sessions.find((s) => s.id === sessionId);
  const timeChosen = !!day && (sessions.length === 0 || !!session);
  // Пока не отмечено, кто идёт, добавить нельзя.
  const whoChosen = people.length === 0 || going.length > 0;
  const ready = timeChosen && whoChosen;
  const verb = moveMode || inPlan ? "Перенести" : "В план";
  // Напоминания приходят только в аккаунт, поэтому гостю их не обещаем.
  const reminder = day && timeChosen && family?.menuUser
    ? getPlanReminderLabel({ eventDateTime: parsePlanDateTimeInTz(day, session?.time) })
    : null;
  const chip = day ? fmtDateChip(day) : null;
  const submit = !day ? "Выберите день" : !timeChosen ? "Выберите сеанс" : !whoChosen ? "Выберите, кто идёт"
    : `${verb}: ${dayName(day).name}, ${session?.time ?? `${chip!.day} ${chip!.month}`}`;

  return (
    <div className={BODY}>
      {/* Заголовок стоит в одной строке с крестиком окна, билет — под ним. */}
      <h2 className={HEADING}>
        {moveMode ? "Когда перенести?" : "Когда идём?"}
      </h2>
      {inPlan && !moveMode && initialDateISO && (
        <p className="mt-1 text-[14px] text-[#5C544B]">Уже в плане на {fmtDateChip(initialDateISO).day} {fmtDateChip(initialDateISO).month}</p>
      )}
      <div className="mt-4">
        <ActivityTicketCard source={{
          ...ticket,
          title: session?.title?.trim() ? `${title.replace(/\.+$/, "")}. ${session.title.trim()}` : ticket?.title ?? title,
        }} />
      </div>

      {options.length === 0 ? (
        <p className="mt-4 text-[15px] text-[#5C544B]">Будущих дат нет. Можно оставить в идеях.</p>
      ) : (
        <>
          <DayTiles options={options} value={day} onPick={pickDay} />

          {sessionsByDate && (
            <>
              <h3 className={LABEL}>Сеанс</h3>
              <div role="group" aria-label="Сеанс" className="flex min-h-12 flex-wrap items-center gap-2.5">
                {!day ? <span className="text-[16px] text-[#5C544B]">Сначала выберите день</span>
                  : sessions.length === 0 ? <span className="text-[16px] text-[#5C544B]">Время по записи — уточните у организатора</span>
                  : sessions.map((s) => (
                    <button key={s.id} type="button" aria-pressed={s.id === sessionId} onClick={() => setSessionId(s.id)}
                      className={cn(choice(s.id === sessionId), PILL)}>
                      {s.time}
                    </button>
                  ))}
              </div>
            </>
          )}

          {people.length > 0 && (
            <>
              <h3 className={LABEL}>Кто идёт?</h3>
              <div role="group" aria-label="Кто идёт" className="flex flex-wrap gap-2">
                {people.map((p) => {
                  const on = going.includes(p.id);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} className={cn(choice(on), PILL)}
                      onClick={() => setAttendees(on ? going.filter((id) => id !== p.id) : [...going, p.id])}>
                      {p.kind === "adult" ? SELF_LABEL : personaName(p)}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <button type="button" disabled={!ready} onClick={() => {
              if (people.length > 0) writeLastAttendees(going);
              onConfirm(day!, sessionId, people.length > 0 ? going : undefined, session?.time);
            }}
            className={PRIMARY}>
            {submit}
          </button>
          {reminder && (
            <p className="mt-2.5 flex items-center justify-center gap-2 text-[14px] text-[#5C544B]">
              <BellIcon className="h-4 w-4 shrink-0 text-[#EF8759]" />
              {reminder.charAt(0).toUpperCase() + reminder.slice(1)}
            </p>
          )}
        </>
      )}

      {isIdea && collectionLink ? (
        <a href={collectionLink.href} className="mt-2.5 flex h-[54px] items-center justify-center gap-2.5 rounded-full bg-[#F6F1E9] px-5 text-[17px] font-semibold text-[#141210]">
          <HeartFilledIcon className="h-5 w-5 shrink-0 text-[#EF8759]" />
          <span className="truncate">В идеях: {collectionLink.title}</span>
        </a>
      ) : onIdea ? (
        <button type="button" onClick={onIdea}
          className="mt-2.5 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-[#F6F1E9] text-[17px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
          {isIdea ? <HeartFilledIcon className="h-5 w-5 text-[#EF8759]" /> : <HeartIcon className="h-5 w-5 text-[#EF8759]" />}
          {isIdea ? "В коллекцию" : "Сохранить в идеи"}
        </button>
      ) : null}
      {onBirthday && <button type="button" onClick={onBirthday} className={cn(QUIET, "mt-2")}>Добавить в сценарий ДР</button>}
      {onRemoveIdea && <button type="button" onClick={onRemoveIdea} className={cn(QUIET, "mt-2")}>Убрать из идей</button>}
      {onRemovePlan && <button type="button" onClick={onRemovePlan} className={cn(QUIET, "mt-2")}>Убрать из плана</button>}
    </div>
  );
}
