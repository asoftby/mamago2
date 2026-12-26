import React, { type CSSProperties, type ReactNode } from "react";
import { PLAN_STATUS_LABEL, PLAN_STATUS_TONE, type PlanStatus } from "@/features/my-plan/lib/planStatus";
import { dayOfMonth, monthGenitive, weekdayFull } from "@/lib/date/dateKey";

/** Один вид дня плана для вошедшего, гостя и примера: время слева, точка на линии, запись справа. */
export function DayHeading({ date, children }: { date: string; children?: ReactNode }) {
  return (
    <div className="mb-3 mt-5 flex items-baseline gap-2">
      <h2 className="m-0 text-[22px] font-semibold leading-tight text-[#141210] first-letter:uppercase">{weekdayFull(date)}</h2>
      <span className="text-[19px] text-[#6B635A]">{dayOfMonth(date)} {monthGenitive(date)}</span>
      {children}
    </div>
  );
}

export function TimelineRow({ time, status = "plan", last = false, className = "", style, children }: {
  time?: ReactNode;
  status?: PlanStatus;
  last?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const tone = PLAN_STATUS_TONE[status].fg;
  return (
    <div className={`grid grid-cols-[44px_12px_minmax(0,1fr)] gap-x-3 ${className}`} style={style}>
      <span className="text-[15px] font-semibold leading-6 tabular-nums text-[#141210]">{time}</span>
      <span aria-hidden className="flex flex-col items-center">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full border-2" style={{ borderColor: tone, background: status === "ok" ? tone : "#fff" }} />
        {last ? null : <span className="mt-1 w-0.5 flex-1 rounded-full bg-[#EEE7DC]" />}
      </span>
      <div className={`flex min-w-0 flex-col items-start gap-1 ${last ? "" : "pb-5"}`}>{children}</div>
    </div>
  );
}

export function StatusPill({ status, label }: { status: PlanStatus; label?: string }) {
  const text = label ?? PLAN_STATUS_LABEL[status];
  if (!text) return null;
  const { bg, fg } = PLAN_STATUS_TONE[status];
  return <span className="mt-1 inline-flex rounded-full px-3 py-1 text-[13px] font-semibold" style={{ background: bg, color: fg }}>{text}</span>;
}
