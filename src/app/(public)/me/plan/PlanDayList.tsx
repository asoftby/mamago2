"use client";

import { PLAN_EMPTY_TEXT } from "@/features/my-plan/lib/planStatus";
import React, { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import type { SerializedPlanItem } from "./PlanPageClient";
import { PlanItemCard, type VisibilityChange } from "./PlanItemCard";
import type { FamilyView } from "@/features/my-plan/lib/planVisibilityView";
import { addDays, todayKey } from "@/lib/date/dateKey";
import { DayHeading } from "./PlanTimeline";
import { resolveScenarioCtaState, resolveScenarioCtaLabel } from "@/features/my-plan/lib/canOpenDayScenario";

type Props = {
  /** Меню у заголовка дня и кнопка под записями: только у выбранного дня. */
  headingMenu?: ReactNode;
  footer?: ReactNode;
  date: string;
  items: SerializedPlanItem[];
  focusItemId?: string | null;
  participantNameById: ReadonlyMap<string, string>;
  onRemove: (id: string) => void;
  familyView?: FamilyView | null;
  onVisibilityChange?: VisibilityChange;
  onEditManual: (item: SerializedPlanItem) => void;
  conflictIds: ReadonlySet<string>;
  /** undefined = no Scenario yet for this date. */
  scenarioStatus?: "ready" | "changed";
};

function ScenarioCta({
  date,
  itemCount,
  scenarioStatus,
}: {
  date: string;
  itemCount: number;
  scenarioStatus?: "ready" | "changed";
}) {
  const state = resolveScenarioCtaState(itemCount, scenarioStatus);
  const label = resolveScenarioCtaLabel(state);
  if (!label || process.env.NEXT_PUBLIC_ENABLE_LEGACY_DAY_SCENARIO !== "true") return null;

  const href = `/minsk/my-plan/${date}/scenario`;

  return (
    <div style={{ marginTop: 10 }}>
      <Link
        href={href}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 13,
          fontWeight: 600,
          color: scenarioStatus === "changed" ? "#B45309" : "#C24E22",
          textDecoration: "none",
          whiteSpace: "nowrap",
        }}
      >
        {label} →
      </Link>
    </div>
  );
}

/** «В это же время: Шахматы (Степан)» — по записям того же дня с тем же началом. */
function conflictNote(item: SerializedPlanItem, items: SerializedPlanItem[], conflictIds: ReadonlySet<string>, names: ReadonlyMap<string, string>) {
  if (!conflictIds.has(item.id)) return undefined;
  const other = items.find((o) => o.id !== item.id && conflictIds.has(o.id) && o.startsAt === item.startsAt);
  if (!other) return "Пересекается по времени";
  const name = names.get(other.childId ? `child:${other.childId}` : `adult:${other.assigneeUserId}`);
  return `В это же время: ${other.activity?.title ?? other.title}${name ? ` (${name})` : ""}`;
}

export function PlanDayList({ headingMenu, footer, date, items, focusItemId, participantNameById, onRemove, familyView, onVisibilityChange, onEditManual, conflictIds, scenarioStatus }: Props) {
  const today = todayKey();
  const focusedRef = useRef<HTMLDivElement>(null);
  const hasFocusedItem = items.some((item) => item.id === focusItemId);
  useEffect(() => {
    if (hasFocusedItem) focusedRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusItemId, hasFocusedItem, date]);

  return (
    <div>
      <DayHeading date={date}>{headingMenu}</DayHeading>
      <ScenarioCta date={date} itemCount={items.length} scenarioStatus={scenarioStatus} />

      {/* Items or empty state */}
      {items.length > 0 ? (
        <div className="flex flex-col">
          {items.map((item, index) => (
            <div key={item.id} ref={item.id === focusItemId ? focusedRef : undefined}
              className={item.id === focusItemId ? "rounded-xl ring-2 ring-blue-400 ring-offset-2" : undefined}>
            <PlanItemCard
              item={item}
              participantName={item.childId ? participantNameById.get(`child:${item.childId}`) : item.assigneeUserId ? participantNameById.get(`adult:${item.assigneeUserId}`) : undefined}
              onRemove={onRemove}
              onEdit={onEditManual}
              conflictNote={conflictNote(item, items, conflictIds, participantNameById)}
              last={index === items.length - 1}
              familyView={familyView}
              onVisibilityChange={onVisibilityChange}
            />
            </div>
          ))}
        </div>
      ) : (
        <p role="status" className={PLAN_EMPTY_TEXT}>
          На {date === today ? "сегодня" : date === addDays(today, 1) ? "завтра" : "этот день"} планов нет.
        </p>
      )}
      {footer ? <div className="mt-4">{footer}</div> : null}
    </div>
  );
}
