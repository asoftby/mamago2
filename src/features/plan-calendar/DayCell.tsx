"use client";

import { forwardRef } from "react";
import {
  dayOfMonth,
  monthShort,
  weekdayShort,
  type DateKey,
} from "@/lib/date/dateKey";
import { dayAriaLabel } from "./lib/labels";
import { ownerColor } from "./lib/ownerColor";
import styles from "./plan-calendar.module.css";

type DayCellProps = {
  dateKey: DateKey;
  today: DateKey;
  selected: boolean;
  owners: readonly string[];
  tabIndex: 0 | -1;
  onSelect: (d: DateKey) => void;
};

const MAX_DOTS = 3;

/** One day: weekday label, number, up to three owner dots. */
export const DayCell = forwardRef<HTMLButtonElement, DayCellProps>(function DayCell(
  { dateKey, today, selected, owners, tabIndex, onSelect },
  ref,
) {
  const isToday = dateKey === today;
  const firstOfMonth = dayOfMonth(dateKey) === 1;
  const className = [
    styles.cell,
    selected ? styles.selected : "",
    isToday ? styles.today : "",
    owners.length ? styles.busy : "",
  ].filter(Boolean).join(" ");

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={dayAriaLabel(dateKey, { today: isToday, count: owners.length })}
      aria-current={isToday ? "date" : undefined}
      tabIndex={tabIndex}
      data-day={dateKey}
      className={className}
      onClick={() => onSelect(dateKey)}
    >
      <span className={styles.dow}>
        {firstOfMonth ? monthShort(dateKey) : weekdayShort(dateKey)}
      </span>
      <span className={styles.num}>{dayOfMonth(dateKey)}</span>
      <span className={styles.dots} aria-hidden>
        {owners.slice(0, MAX_DOTS).map((owner) => (
          <span
            key={owner}
            className={styles.dot}
            style={selected ? undefined : { background: ownerColor(owner) }}
          />
        ))}
      </span>
    </button>
  );
});
