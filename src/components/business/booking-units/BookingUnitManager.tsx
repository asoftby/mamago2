"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { BookingRow } from "@/components/business/bookings/BookingRow";
import { StickyAddButton } from "@/components/business/shared/StickyAddButton";
import { ToneChips } from "@/components/business/shared/ToneChips";
import { FIELD, LABEL, SELECT, SUBMIT } from "@/components/business/shared/modalFields";
import { CalendarIcon, CheckIcon, CloseIcon, PlusIcon } from "@/components/icons/solar";
import { pluralize } from "@/lib/formatters/pluralize";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { BookingUnitCalendar } from "./BookingUnitCalendar";
import {
  WEEKDAYS, asMinutes, asTime, emptyUnitForm, fromUnitDetail, toUnitPayload,
  type DateException, type UnitDetail, type UnitForm, type UnitSummary, type WeekRule,
} from "./bookingUnitForm";

type OfferOption = { id: string; title: string; status: string };
type ApiError = { error?: string };
const API = "/api/business/booking-units";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body: ApiError = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || "Не удалось выполнить действие");
  }
  return body as unknown as T;
}

const SHORT_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const CARD = "rounded-[22px] bg-white px-4";
const ROUND = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]";
const TIME = "h-11 w-full min-w-0 rounded-xl bg-[#F6F1E9] px-2 text-center text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] [&::-webkit-calendar-picker-indicator]:hidden";
const STATUSES = [
  { value: "ACTIVE", label: "Активен", tone: "success" },
  { value: "INACTIVE", label: "Выключен", tone: "muted" },
] as const;
const NUMBERS = [
  { key: "capacity", label: "Вместимость", unit: "чел.", min: 1, max: 1000, required: false },
  { key: "minDurationMinutes", label: "Минимум по времени", unit: "мин", min: 15, max: 1440, required: false },
  { key: "prepMinutes", label: "Подготовка до", unit: "мин", min: 0, max: 240, required: true },
  { key: "cleanupMinutes", label: "Уборка после", unit: "мин", min: 0, max: 240, required: true },
  { key: "stepMinutes", label: "Шаг записи", unit: "мин", min: 5, max: 240, required: true },
] as const;

/** Начало и конец интервала. «00:00» в конце — это полночь, то есть 24:00. */
function TimeRange({ label, start, end, onChange }: {
  label: string; start: number; end: number;
  onChange: (fields: { startMinutes?: number; endMinutes?: number }) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-80">
      <input aria-label={label + ": начало"} type="time" required className={TIME} value={asTime(start)}
        onChange={(e) => onChange({ startMinutes: asMinutes(e.target.value) })} />
      <span className="text-[#6F675F]">—</span>
      <input aria-label={label + ": окончание"} type="time" required className={TIME} value={asTime(end % 1440)}
        onChange={(e) => { const minutes = asMinutes(e.target.value); onChange({ endMinutes: minutes === 0 ? 1440 : minutes }); }} />
    </div>
  );
}

export function BookingUnitManager({ offers }: { offers: OfferOption[] }) {
  const [units, setUnits] = useState<UnitSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UnitForm | null>(null);

  async function reload() {
    setLoading(true);
    setListError("");
    try {
      const data = await getJson<{ units: UnitSummary[] }>(API);
      setUnits(data.units);
    } catch {
      setListError("Не удалось загрузить список ресурсов");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    getJson<{ units: UnitSummary[] }>(API)
      .then(data => { if (alive) setUnits(data.units); })
      .catch(() => { if (alive) setListError("Не удалось загрузить список ресурсов"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  function createUnit() {
    setError("");
    setEditingId(null);
    setForm(emptyUnitForm());
  }

  async function editUnit(id: string) {
    setBusy(true);
    setError("");
    try {
      const data = await getJson<{ unit: UnitDetail }>(API + "/" + encodeURIComponent(id));
      setForm(fromUnitDetail(data.unit));
      setEditingId(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Не удалось открыть ресурс");
    } finally { setBusy(false); }
  }

  function patch(p: Partial<UnitForm>) {
    setForm(old => old ? { ...old, ...p } : old);
  }

  function patchRule(index: number, fields: Partial<WeekRule>) {
    setForm(old => old ? {
      ...old,
      rules: old.rules.map((rule, i) => i === index ? { ...rule, ...fields } : rule),
    } : old);
  }

  function addRule(weekday: number) {
    setForm(old => {
      if (!old) return old;
      const ends = old.rules.filter(rule => rule.weekday === weekday).map(rule => rule.endMinutes);
      const start = ends.length ? Math.min(ends[ends.length - 1], 1320) : 600;
      // Первый интервал дня — обычные 10:00–18:00, следующий — ещё два часа.
      return { ...old, rules: [...old.rules, { weekday, startMinutes: start, endMinutes: ends.length ? Math.min(1440, start + 120) : 1080 }] };
    });
  }

  function patchException(index: number, fields: Partial<DateException>) {
    setForm(old => old ? {
      ...old,
      exceptions: old.exceptions.map((item, i) => i === index ? { ...item, ...fields } : item),
    } : old);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || busy) return;
    if (form.rules.length === 0) {
      setError("Добавьте хотя бы один рабочий интервал");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const id = editingId;
      await getJson(id ? API + "/" + encodeURIComponent(id) : API, {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toUnitPayload(form)),
      });
      await reload();
      setForm(null);
      setEditingId(null);
      toast.success(id ? "Ресурс обновлён" : "Ресурс создан");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally { setBusy(false); }
  }

  const close = () => { if (!busy) { setForm(null); setEditingId(null); setError(""); } };

  return (
    <div>
      {loading ? <div role="status" aria-label="Загрузка ресурсов" className="h-16 animate-pulse rounded-2xl bg-[#F6F1E9]" /> : null}
      {listError ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">{listError}</p>
          <Button variant="outline" size="sm" onClick={() => void reload()}>Повторить</Button>
        </div>
      ) : null}
      {!loading && !listError && units.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#6F675F]">Добавьте зал или исполнителя и укажите, когда он свободен.</p>
      ) : null}
      <ul className="divide-y divide-[#ECE6DD]">
        {units.map(unit => (
          <li key={unit.id}>
            <BookingRow
              tile={unit.capacity ? { main: unit.capacity, sub: "чел." } : { main: <CalendarIcon className="h-6 w-6" /> }}
              title={unit.name}
              details={pluralize(unit.offers.length, ["предложение", "предложения", "предложений"])}
              tone={unit.status !== "ACTIVE" ? "muted" : unit.offers.length ? "success" : "alert"}
              hint={unit.status !== "ACTIVE" ? "Выключен" : unit.offers.length ? "Активен" : "Клиенты пока не могут записаться"}
              onOpen={() => { if (!busy) void editUnit(unit.id); }}
            />
          </li>
        ))}
      </ul>
      <StickyAddButton label="Добавить ресурс" onClick={createUnit} />

      {form ? (
        <ResponsiveOverlay
          open
          onOpenChange={(open) => { if (!open) close(); }}
          a11yTitle={editingId ? "Ресурс" : "Новый ресурс"}
          title={editingId ? "Ресурс" : "Новый ресурс"}
          dismissible={false}
          sheetContentClassName="bg-[#FBF8F4]"
          dialogContentClassName="bg-[#FBF8F4]"
          footer={
            <div className="space-y-2 p-3">
              {error ? <p role="alert" className="text-sm text-[#9B1C31]">{error}</p> : null}
              {error && editingId ? (
                <button type="button" disabled={busy} onClick={() => void editUnit(editingId)} className="min-h-11 text-sm font-semibold text-[#0369A1]">
                  Загрузить актуальную версию
                </button>
              ) : null}
              <button type="submit" form="booking-unit" disabled={busy} className={SUBMIT}>
                {busy ? "Сохраняем…" : editingId ? "Сохранить" : "Создать ресурс"}
              </button>
            </div>
          }
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
        <form id="booking-unit" onSubmit={event => void save(event)} className="space-y-3">
          <Input aria-label="Название ресурса" required maxLength={120} value={form.name} onChange={e => patch({ name: e.target.value })} placeholder="Название, например «Игровая комната»" className={FIELD} />
          {editingId ? <ToneChips label="Статус ресурса" options={STATUSES} value={form.status} onChange={(status) => patch({ status })} /> : null}

          <div className={cn(CARD, "divide-y divide-[#ECE6DD]")}>
            {NUMBERS.map((field) => (
              <label key={field.key} className="flex min-h-14 items-center gap-2 text-[16px] text-[#141210]">
                <span className="min-w-0 flex-1">{field.label}</span>
                <input type="number" inputMode="numeric" step={1} min={field.min} max={field.max} required={field.required}
                  value={form[field.key]} onChange={e => patch({ [field.key]: e.target.value })} placeholder="—"
                  className="h-11 w-20 rounded-xl bg-[#F6F1E9] px-2 text-center outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]" />
                <span className="w-9 text-[13px] text-[#6F675F]">{field.unit}</span>
              </label>
            ))}
          </div>

          <section aria-label="Рабочие часы" className={cn(CARD, "py-3")}>
            <h3 className="text-[17px] font-semibold text-[#141210]">Рабочие часы</h3>
            <p className="text-[13px] text-[#6F675F]">По Минску. «00:00» в конце — до полуночи.</p>
            <div className="mt-2 space-y-2">
              {WEEKDAYS.map((day, dayIndex) => {
                const weekday = dayIndex + 1;
                const dayRules = form.rules.map((rule, index) => ({ rule, index })).filter(item => item.rule.weekday === weekday);
                const works = dayRules.length > 0;
                return (
                  <div key={weekday} className="flex items-start gap-2">
                    <button type="button" aria-pressed={works} aria-label={day}
                      onClick={() => works ? patch({ rules: form.rules.filter(rule => rule.weekday !== weekday) }) : addRule(weekday)}
                      className={cn(ROUND, "text-[14px] font-semibold", works ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#6F675F]")}>
                      {SHORT_DAYS[dayIndex]}
                    </button>
                    <div className="min-w-0 flex-1 space-y-2">
                      {!works ? <p className="flex h-11 items-center text-[15px] text-[#6F675F]">Выходной</p> : null}
                      {dayRules.map(({ rule, index }, position) => (
                        <div className="flex items-center gap-1.5" key={index}>
                          <TimeRange label={day} start={rule.startMinutes} end={rule.endMinutes} onChange={(fields) => patchRule(index, fields)} />
                          {position === 0 ? (
                            <button type="button" aria-label={day + ": добавить интервал"} onClick={() => addRule(weekday)} className={ROUND}>
                              <PlusIcon className="h-5 w-5" />
                            </button>
                          ) : (
                            <button type="button" aria-label={day + ": удалить интервал"} onClick={() => patch({ rules: form.rules.filter((_, i) => i !== index) })} className={ROUND}>
                              <CloseIcon className="h-5 w-5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-label="Предложения" className={cn(CARD, "py-3")}>
            <h3 className="text-[17px] font-semibold text-[#141210]">Предложения</h3>
            {offers.length === 0 ? (
              <p className="text-[13px] text-[#6F675F]">Праздничных предложений пока нет. Привязать можно позже.</p>
            ) : (
              <div className="max-h-56 divide-y divide-[#ECE6DD] overflow-y-auto">
                {offers.map(offer => (
                  <label key={offer.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-[15px]">
                    <input type="checkbox" className="size-5 shrink-0 accent-[#0369A1]" checked={form.offerIds.includes(offer.id)} onChange={event => patch({
                      offerIds: event.target.checked ? [...form.offerIds, offer.id] : form.offerIds.filter(id => id !== offer.id),
                    })} />
                    <span className="min-w-0 flex-1">{offer.title}</span>
                  </label>
                ))}
              </div>
            )}
          </section>

          {editingId ? (
            <section aria-label="Закрытые даты" className="space-y-3">
              <h3 className="text-[17px] font-semibold text-[#141210]">Закрытые даты</h3>
              {form.exceptions.map((exception, index) => (
                <div key={index} className={cn(CARD, "space-y-3 py-3")}>
                  <div className="flex items-end gap-2">
                    <label className={cn(LABEL, "flex-1")}>Дата
                      <Input type="date" required value={exception.date} onChange={e => patchException(index, { date: e.target.value })} className={cn(FIELD, "bg-[#F6F1E9]")} />
                    </label>
                    <button type="button" aria-label="Удалить дату" onClick={() => patch({ exceptions: form.exceptions.filter((_, i) => i !== index) })} className={cn(ROUND, "h-14")}>
                      <CloseIcon className="h-5 w-5" />
                    </button>
                  </div>
                  <select aria-label="Изменение" value={exception.kind} className={cn(SELECT, "bg-[#F6F1E9]")} onChange={e => patchException(index, { kind: e.target.value as DateException["kind"] })}>
                    <option value="CLOSED">Закрыто</option>
                    <option value="OPEN_OVERRIDE">Открыто дополнительно</option>
                  </select>
                  <button type="button" aria-pressed={exception.startMinutes === null}
                    onClick={() => patchException(index, exception.startMinutes === null ? { startMinutes: 600, endMinutes: 1080 } : { startMinutes: null, endMinutes: null })}
                    className={cn("flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold", exception.startMinutes === null ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]")}>
                    {exception.startMinutes === null ? <CheckIcon className="h-4 w-4" /> : null}
                    Весь день
                  </button>
                  {exception.startMinutes !== null && exception.endMinutes !== null ? (
                    <TimeRange label="Часы даты" start={exception.startMinutes} end={exception.endMinutes} onChange={(fields) => patchException(index, fields)} />
                  ) : null}
                </div>
              ))}
              <button type="button" onClick={() => patch({
                exceptions: [...form.exceptions, { date: "", kind: "CLOSED", startMinutes: null, endMinutes: null }],
              })} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F6F1E9] text-[15px] font-semibold">
                <PlusIcon className="h-5 w-5" /> Добавить дату
              </button>
            </section>
          ) : null}
        </form>
        {editingId ? <BookingUnitCalendar unitId={editingId} /> : null}
          </div>
        </ResponsiveOverlay>
      ) : null}
    </div>
  );
}
