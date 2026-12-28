"use client";

import type { EventSeatMode } from "@/lib/booking/eventSeatPolicy";
import { LABEL, PILL, choice } from "@/components/activity/sheetUi";
import { cn } from "@/lib/utils";
import {
  BOOKING_CHILD_NAME_MAX,
  BOOKING_MAX_ADULTS,
  childAgeWarning,
  type EventAgeRule,
} from "@/lib/booking/bookingParticipants";
import {
  canAddChild,
  clampAdults,
  parseManualAge,
  type ParticipantsDraft,
} from "./participantsDraft";

export type ProfileChild = { id: string; name: string | null; age: number | null };

/** Поле ввода окна записи. */
export const FIELD = "h-14 w-full min-w-0 rounded-2xl border-0 bg-[#F6F1E9] px-4 text-[16px] text-[#141210] outline-none placeholder:text-[#6F675F] focus-visible:ring-2 focus-visible:ring-[#EF8759] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-500";

type Props = {
  value: ParticipantsDraft;
  onChange: (next: ParticipantsDraft) => void;
  /** Дети из профиля вошедшего; у гостя пусто — только ручной ввод. */
  profile?: ProfileChild[];
  ageRule?: EventAgeRule | null;
  /** Ошибки ручных детей по key (после попытки отправки). */
  errors?: Record<string, string>;
  seatMode?: EventSeatMode;
};

let manualSeq = 0;

const STEP = "flex size-11 items-center justify-center rounded-full bg-[#F6F1E9] text-[20px] outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:opacity-40";

/** Счётчик людей «− N +»: общий для окон записи. */
export function Stepper({ label, of, value, max, onChange }: {
  label: string; of: string; value: number; max: number; onChange: (next: number) => void;
}) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <span className="text-[16px]">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Меньше ${of}`} disabled={value <= 0} className={STEP} onClick={() => onChange(value - 1)}>−</button>
        <span className="min-w-6 text-center text-[17px] font-semibold" aria-live="polite">{value}</span>
        <button type="button" aria-label={`Больше ${of}`} disabled={value >= max} className={STEP} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

function Warning({ text }: { text: string }) {
  return (
    <p className="m-0 mt-1.5 text-xs font-semibold" style={{ color: "#8A5A00" }} role="status">
      {text}
    </p>
  );
}

/** Блок «Кто идёт?»: дети из профиля, ручные дети и взрослые. Данные детей — только возраст и имя. */
export function BookingParticipantsField({ value, onChange, profile = [], ageRule = null, errors = {}, seatMode = "ALL" }: Props) {
  const toggleProfile = (id: string) => {
    const selected = value.profileChildIds.includes(id);
    if (!selected && !canAddChild(value)) return;
    onChange({
      ...value,
      profileChildIds: selected ? value.profileChildIds.filter((x) => x !== id) : [...value.profileChildIds, id],
    });
  };

  const selectedProfile = profile.filter((child) => value.profileChildIds.includes(child.id));
  
  return (
    <div>
      <h3 className={LABEL}>Кто идёт?</h3>
      <div role="group" aria-label="Кто идёт" className="flex flex-wrap gap-2">
        {profile.map((child) => {
          const on = value.profileChildIds.includes(child.id);
          return (
            <button key={child.id} type="button" aria-pressed={on} onClick={() => toggleProfile(child.id)} className={cn(choice(on), PILL)}>
              {child.name?.trim().split(/\s+/)[0] || "Ребёнок"}
            </button>
          );
        })}
        {canAddChild(value) ? (
          <button type="button" className={cn(choice(false), PILL)}
            onClick={() => onChange({ ...value, manual: [...value.manual, { key: `m${++manualSeq}`, age: "", name: "" }] })}>
            + Ребёнок
          </button>
        ) : null}
      </div>
      {selectedProfile.map((child) => {
        const warning = childAgeWarning(child.age, ageRule);
        return warning ? <Warning key={child.id} text={`${child.name?.trim() || "Ребёнок"}: ${warning.toLowerCase()}`} /> : null;
      })}

      {value.manual.map((child) => {
        const age = parseManualAge(child.age);
        const warning = age !== null ? childAgeWarning(age, ageRule) : null;
        const error = age === null ? errors[child.key] : undefined;
        const patch = (next: Partial<typeof child>) =>
          onChange({ ...value, manual: value.manual.map((m) => (m.key === child.key ? { ...m, ...next } : m)) });
        return (
          <div key={child.key} className="mt-2">
            <div className="grid grid-cols-[92px_1fr_44px] items-center gap-2">
              <input type="text" inputMode="numeric" maxLength={2} placeholder="Возраст" aria-label="Возраст ребёнка"
                aria-invalid={Boolean(error)} className={FIELD} value={child.age}
                onChange={(e) => patch({ age: e.target.value.replace(/\D/g, "") })} />
              <input type="text" maxLength={BOOKING_CHILD_NAME_MAX} placeholder="Имя" aria-label="Имя ребёнка"
                className={FIELD} value={child.name} onChange={(e) => patch({ name: e.target.value })} />
              <button type="button" aria-label="Убрать ребёнка" className={STEP}
                onClick={() => onChange({ ...value, manual: value.manual.filter((m) => m.key !== child.key) })}>
                ×
              </button>
            </div>
            {error ? <p role="alert" className="m-0 mt-1.5 text-[13px] font-semibold text-red-700">{error}</p> : null}
            {warning ? <Warning text={warning} /> : null}
          </div>
        );
      })}

      {seatMode !== "CHILDREN" ? (
        <Stepper label="Взрослые" of="взрослых" value={value.adults} max={BOOKING_MAX_ADULTS}
          onChange={(adults) => onChange({ ...value, adults: clampAdults(adults) })} />
      ) : null}
    </div>
  );
}
