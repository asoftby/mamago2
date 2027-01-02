"use client";

/** Общие части окна «Когда идём?»: им пользуются и «В план», и запись на событие. */
import * as React from "react";
import { fmtDateChip } from "@/components/save-flow/dateFormat";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { addDaysLocal, getLocalDateKey, calendarDateKey } from "@/lib/date/localDateKey";
import { cn } from "@/lib/utils";

/** Мест в сетке дней. Если дат больше, последнее занимает «Другая дата». */
const DAY_SLOTS = 6;

const CHOICE = "border-0 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#141210]";
export const choice = (on: boolean) => cn(CHOICE, on ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]");
export const PILL = "h-12 rounded-full px-5 text-[16px] font-semibold";
export const LABEL = "mb-2.5 mt-[22px] text-[17px] font-semibold";
export const QUIET = "min-h-11 w-full rounded-full text-[16px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
/** Строка шапки стоит вровень с крестиком: отступ 16px и высота 40px, как у него. */
export const HEADING = "t-window flex min-h-10 items-center pr-12 text-[#141210]";
export const BODY = "min-w-0 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4";
export const PRIMARY = "mt-6 h-[60px] w-full rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:bg-[#8A8179]";

export function dayName(iso: string): { name: string; sub: string } {
  const chip = fmtDateChip(iso);
  const today = getLocalDateKey();
  const sub = `${chip.day} ${chip.month}`;
  if (iso === today) return { name: "Сегодня", sub };
  if (iso === addDaysLocal(today, 1)) return { name: "Завтра", sub };
  return { name: chip.dow.charAt(0).toUpperCase() + chip.dow.slice(1), sub };
}

/** Плитки дней; «Другая дата» открывает календарь на их месте. */
export function DayTiles({ options, value, onPick }: { options: string[]; value: string | null; onPick: (iso: string) => void }) {
  const [calendar, setCalendar] = React.useState(false);
  if (calendar) {
    return (
      <div className="mt-4">
        <DatePicker value={value ? new Date(`${value}T00:00:00`) : null} disablePast allowedDateKeys={options}
          onDateChange={(date) => { if (!date) return; onPick(calendarDateKey(date)); setCalendar(false); }} />
        <button type="button" onClick={() => setCalendar(false)} className={QUIET}>Назад</button>
      </div>
    );
  }
  // Выбранный в календаре день встаёт на место последней плитки.
  const more = options.length > DAY_SLOTS;
  const tiles = options.slice(0, more ? DAY_SLOTS - 1 : DAY_SLOTS);
  if (value && !tiles.includes(value)) tiles[tiles.length - 1] = value;
  return (
    <div role="group" aria-label="День" className="mt-4 grid grid-cols-3 gap-2.5">
      {tiles.map((iso) => {
        const { name, sub } = dayName(iso);
        return (
          <button key={iso} type="button" data-iso={iso} aria-pressed={value === iso} onClick={() => onPick(iso)}
            className={cn(choice(value === iso), "flex h-16 flex-col justify-center gap-0.5 rounded-[18px] px-3.5 text-left")}>
            <span className="text-[17px] font-semibold">{name}</span>
            <span className="text-[14px]">{sub}</span>
          </button>
        );
      })}
      {more && (
        <button type="button" onClick={() => setCalendar(true)}
          className={cn(choice(false), "h-16 rounded-[18px] px-3.5 text-left text-[15px] font-semibold leading-tight")}>
          Другая дата
        </button>
      )}
    </div>
  );
}

/** Единое окно действия: на телефоне выезжает снизу. */
export function SheetDialog({ open, onOpenChange, title, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Фокус на само окно: иначе первая плитка выглядит выбранной. */}
      <DialogContent aria-describedby={undefined}
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); }}
        className="max-h-[calc(100dvh-2rem)] min-w-0 gap-0 overflow-x-hidden overflow-y-auto bg-white p-0 sm:max-w-md sm:rounded-3xl">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
