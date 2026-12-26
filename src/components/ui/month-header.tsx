import type { ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

type MonthHeaderProps = {
  title: string;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  prevLabel: string;
  nextLabel: string;
  compact?: boolean;
  /** Стоит между месяцем и стрелками; на узком экране переносится под месяц (например «Сегодня»). */
  note?: ReactNode;
  /** Кнопка рядом со стрелками. */
  action?: ReactNode;
  prevClassName?: string;
  nextClassName?: string;
};

/** Строка «месяц — стрелки» всех календарей: при смене вида ничего не сдвигается. */
export function MonthHeader({ title, onPrev, onNext, prevDisabled, nextDisabled, prevLabel, nextLabel, compact = false, note, action, prevClassName, nextClassName }: MonthHeaderProps) {
  const button = cn(
    "flex shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] disabled:cursor-not-allowed disabled:text-[#b3aba3]",
    compact ? "h-8 w-8" : "h-11 w-11",
  );

  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <div aria-live="polite" className={cn("whitespace-nowrap font-semibold leading-6 text-[#141210] [font-feature-settings:normal]", compact ? "text-[15px]" : "text-lg")}>{title}</div>
        {note ? <div className="mx-auto">{note}</div> : null}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onPrev} disabled={prevDisabled} aria-label={prevLabel} className={cn(button, prevClassName)}>
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <button type="button" onClick={onNext} disabled={nextDisabled} aria-label={nextLabel} className={cn(button, nextClassName)}>
          <ChevronRightIcon className="h-5 w-5" />
        </button>
        {action}
      </div>
    </div>
  );
}
