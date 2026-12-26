"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { FIELD, LABEL } from "@/components/business/shared/modalFields";

type Window = { blockStart: string; blockEnd: string };
type Block = Window & { id: string; source: "MANUAL" | "EXTERNAL"; note: string | null };
type Allocation = Window & { status: "HELD" | "CONFIRMED" };
type ResponseData = { blocks: Block[]; allocations: Allocation[] };
const formatter = new Intl.DateTimeFormat("ru-BY", { timeZone: "Europe/Minsk", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
function dateLabel(date: string) { return formatter.format(new Date(date)); }
/** A datetime-local input represents Minsk wall time; force +03:00 independently of browser timezone. */
function minskISO(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Укажите дату и время");
  const instant = new Date(value + ":00+03:00");
  if (!Number.isFinite(instant.getTime())) throw new Error("Неверная дата");
  return instant.toISOString();
}
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? "Операция не выполнена");
  return payload as T;
}

export function BookingUnitCalendar({ unitId }: { unitId: string }) {
  const endpoint = "/api/business/booking-units/" + encodeURIComponent(unitId) + "/blocks";
  const [windows, setWindows] = useState<ResponseData | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [rangeFrom, setRangeFrom] = useState("");
  const listingUrl = rangeFrom ? endpoint + "?from=" + encodeURIComponent(rangeFrom + "T00:00:00+03:00") : endpoint;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api<ResponseData>(listingUrl).then(data => { if (active) setWindows(data); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Не удалось загрузить занятость"); });
    return () => { active = false; };
  }, [listingUrl]);

  async function refresh(url = listingUrl) { setWindows(await api<ResponseData>(url)); }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockStart: minskISO(start), blockEnd: minskISO(end), note: note.trim() || null }) });
      const chosenDate = start.slice(0, 10);
      setRangeFrom(chosenDate);
      await refresh(endpoint + "?from=" + encodeURIComponent(chosenDate + "T00:00:00+03:00"));
      setStart(""); setEnd(""); setNote(""); setNotice("Время закрыто для бронирования");
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка"); }
    finally { setBusy(false); }
  }
  async function remove(blockId: string) {
    if (busy || !window.confirm("Удалить ручную блокировку?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockId }) });
      await refresh(); setNotice("Блокировка удалена");
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка"); }
    finally { setBusy(false); }
  }
  const field = `${FIELD} bg-[#F6F1E9]`;
  const soft = "h-12 w-full rounded-full bg-[#F6F1E9] text-[15px] font-semibold text-[#141210] disabled:opacity-50";
  return (
    <section aria-label="Занятость" className="space-y-3 rounded-[22px] bg-white p-4">
      <div>
        <h3 className="text-[17px] font-semibold text-[#141210]">Занятость</h3>
        <p className="text-[13px] text-[#6F675F]">31 день, по Минску. Подтверждённые брони удалить нельзя.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-[#9B1C31]">{error}</p> : null}
      {notice ? <p role="status" className="text-sm text-[#1E7A46]">{notice}</p> : null}
      <label className={LABEL}>Показать с даты
        <Input type="date" value={rangeFrom} onChange={event => setRangeFrom(event.target.value)} className={field} />
      </label>
      {!windows ? <p className="text-sm text-[#6F675F]">Загружаем занятость…</p> : (
        <div className="divide-y divide-[#ECE6DD]">
          {windows.blocks.length + windows.allocations.length === 0 ? <p className="py-2 text-sm text-[#6F675F]">Занятых интервалов нет.</p> : null}
          {windows.allocations.map((entry, i) => (
            <div key={"a-" + i} className="py-2 text-sm">
              <strong>{entry.status === "CONFIRMED" ? "Подтверждено" : "Резерв"}</strong>
              <span className="block text-[#6F675F]">{dateLabel(entry.blockStart)} — {dateLabel(entry.blockEnd)}</span>
            </div>
          ))}
          {windows.blocks.map(entry => (
            <div key={entry.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <strong>{entry.source === "MANUAL" ? "Закрыто вручную" : "Внешняя блокировка"}</strong>
                <span className="block text-[#6F675F]">{dateLabel(entry.blockStart)} — {dateLabel(entry.blockEnd)}{entry.note ? " · " + entry.note : ""}</span>
              </span>
              {entry.source === "MANUAL" ? <button type="button" disabled={busy} onClick={() => void remove(entry.id)} className="min-h-11 text-sm font-semibold text-[#9B1C31]">Удалить</button> : null}
            </div>
          ))}
        </div>
      )}
      <button type="button" disabled={busy} className="min-h-11 text-sm font-semibold text-[#0369A1]" onClick={() => { setError(""); void refresh().catch(e => setError(e instanceof Error ? e.message : "Ошибка")); }}>Обновить занятость</button>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-[#0369A1]">Закрыть время вручную</summary>
        <form onSubmit={event => void add(event)} className="grid gap-3 pt-1">
          <label className={LABEL}>Начало<Input type="datetime-local" required value={start} onChange={event => setStart(event.target.value)} className={field} /></label>
          <label className={LABEL}>Окончание<Input type="datetime-local" required value={end} onChange={event => setEnd(event.target.value)} className={field} /></label>
          <Input aria-label="Причина" maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder="Причина, например «ремонт»" className={field} />
          <button type="submit" disabled={busy} className={soft}>{busy ? "Сохраняем…" : "Закрыть время"}</button>
        </form>
      </details>
    </section>
  );
}
