"use client";

import { Plus, Trash2 } from "@/components/icons/solar";
import { TimePicker } from "@/components/openingHours/TimePicker";
import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import { DatePicker } from "@/components/ui/date-picker";
import { DateRangeField } from "@/components/ui/date-range-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatClassDays } from "@/lib/offers/classDisplay";
import {
  emptyClassDate,
  parseClassDurationMinutes,
  type ClassDateSession,
  type ClassSessionGroup,
} from "@/lib/offers/offerClassSchedule";
import { groupDuration, withClassGroups } from "../classOfferForm";
import { BlockTitle, Field, GroupBox, SingleChoice, type ClassGroupBlockProps } from "../components/class/fields";
import { ClosedDaysCalendar } from "../components/ClosedDaysCalendar";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const DURATIONS = [30, 45, 60, 90, 120];

function keyToDate(key: string): Date | null {
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
}

function dateToKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function DurationField({ value, onChange, disabled }: { value: number | null; onChange: (value: number) => void; disabled: boolean }) {
  // Нестандартная длительность старого предложения остаётся видимой.
  const options = value && !DURATIONS.includes(value) ? [...DURATIONS, value].sort((a, b) => a - b) : DURATIONS;
  return (
    <Field label="Длительность" required>
      <SingleChoice label="Длительность" disabled={disabled} value={value ? String(value) : null}
        options={options.map((minutes) => ({ value: String(minutes), label: `${minutes} мин` }))}
        onChange={(minutes) => onChange(Number(minutes))} />
    </Field>
  );
}

/** Когда проходят занятия: расписание открытой группы или даты разового занятия, затем выходные. */
export function StepClassSchedule(props: ClassGroupBlockProps) {
  const { data, onChange, isEditable, activeGroupId } = props;
  const schedule = data.schedule;
  const classSchedule = schedule.classSchedule;
  const group = classSchedule.groups.find((item) => item.id === activeGroupId);

  const patchGroup = (patch: Partial<ClassSessionGroup>) =>
    onChange(withClassGroups(data, classSchedule.groups.map((item) => (item.id === group?.id ? { ...item, ...patch } : item))));
  const setDates = (dates: ClassDateSession[]) =>
    onChange({ schedule: { ...schedule, classSchedule: { ...classSchedule, dates } } });
  const patchDate = (id: string, patch: Partial<ClassDateSession>) =>
    setDates(classSchedule.dates.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  return (
    <div className="space-y-8">
      {data.productType === "REGULAR_ACTIVITY" ? (
        <GroupBox {...props} title="Расписание группы" text="Дни, время и длительность относятся только к открытой группе.">
          {group ? (
            <>
              <Field label="Дни занятий" required>
                <ChipsRow layout="wrap" aria-label="Дни занятий" items={WEEKDAYS.map((day) => ({
                  id: String(day),
                  label: formatClassDays([day]),
                  active: group.days.includes(day),
                  disabled: !isEditable,
                  onClick: () => patchGroup({
                    days: group.days.includes(day) ? group.days.filter((item) => item !== day) : [...group.days, day].sort(),
                  }),
                }))} />
              </Field>
              <Field label="Начало" required>
                <TimePicker value={group.time} onChange={(time) => patchGroup({ time })} disabled={!isEditable} />
              </Field>
              <DurationField value={groupDuration(data, group)} disabled={!isEditable}
                onChange={(durationMin) => patchGroup({ durationMin })} />
              <div className="space-y-2">
                <Label htmlFor={`class-period-${group.id}`}>Даты курса (необязательно)</Label>
                <DateRangeField
                  id={`class-period-${group.id}`}
                  from={group.period === undefined ? classSchedule.periodFrom : group.period?.from ?? null}
                  to={group.period === undefined ? classSchedule.periodTo : group.period?.to ?? null}
                  placeholder="Без ограничения по датам"
                  disabled={!isEditable}
                  onChange={({ from, to }) => patchGroup({ period: from || to ? { from, to } : null })}
                />
                <p className="text-xs text-muted-foreground">Если занятия идут без конца, оставьте поле пустым.</p>
              </div>
            </>
          ) : null}
        </GroupBox>
      ) : (
        <section className="space-y-4" aria-label="Даты занятий">
          <BlockTitle title="Даты занятий" text="Добавьте даты и время начала. Мест можно не указывать." />
          <DurationField value={parseClassDurationMinutes(data.classDuration)} disabled={!isEditable}
            onChange={(minutes) => onChange({ classDuration: `${minutes} минут` })} />
          {classSchedule.dates.map((item, index) => (
            <div key={item.id} className="space-y-3 rounded-2xl border border-border/70 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Занятие {index + 1}</p>
                <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive"
                  disabled={!isEditable} onClick={() => setDates(classSchedule.dates.filter((date) => date.id !== item.id))}>
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Удалить
                </Button>
              </div>
              <div className="flex flex-wrap items-end gap-4">
                <div className="min-w-[200px] flex-1 space-y-2">
                  <Label>Дата</Label>
                  <DatePicker value={keyToDate(item.date)} disabled={!isEditable}
                    onDateChange={(date) => patchDate(item.id, { date: date ? dateToKey(date) : "" })} />
                </div>
                <div className="space-y-2">
                  <Label>Начало</Label>
                  <TimePicker value={item.time} onChange={(time) => patchDate(item.id, { time })} disabled={!isEditable} />
                </div>
                <div className="w-32 space-y-2">
                  <Label htmlFor={`class-date-seats-${item.id}`}>Мест</Label>
                  <Input id={`class-date-seats-${item.id}`} type="number" inputMode="numeric" min={1} placeholder="10"
                    value={item.seats} disabled={!isEditable} className="rounded-xl"
                    onChange={(event) => patchDate(item.id, { seats: event.target.value })} />
                </div>
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" className="w-full rounded-xl border-dashed" disabled={!isEditable}
            onClick={() => setDates([...classSchedule.dates, emptyClassDate()])}>
            <Plus className="mr-2 h-4 w-4" />
            Добавить дату
          </Button>
        </section>
      )}

      <section className="space-y-3" aria-label="Выходные и особые дни">
        <BlockTitle title="Выходные и особые дни"
          text="В закрытые даты занятий не будет ни у одной группы. Нажмите на дату, чтобы закрыть её; повторное нажатие откроет день." />
        <ClosedDaysCalendar
          value={schedule.closedDates}
          onChange={(closedDates) => onChange({ schedule: { ...schedule, closedDates } })}
          disabled={!isEditable}
          numberOfMonths={2}
        />
      </section>
    </div>
  );
}
