"use client";

import { CheckCircle2, AlertTriangle, AlertOctagon, HelpCircle, type LucideIcon } from "@/components/icons/solar";
import type { NodeKey, NodeState } from "@/server/ops/types";
import {
  sortSignals,
  isSignalNew,
  isHealthyEmpty,
  isIndexabilityDevExpected,
  isDevExpectedNoindexSignal,
  NODE_STATE_LABEL,
  NODE_STATE_STYLE,
  NODE_KEY_DISPLAY_LABEL,
  DEV_EXPECTED_SIGNAL_HEADING,
  DEV_EXPECTED_SIGNAL_BODY,
  type SortableSignal,
} from "../_lib/operationsSignalPresentation";
import { OperationsSignalCard, type DisplaySignal } from "./OperationsSignalCard";

const NODE_ICON: Record<NodeState, LucideIcon> = {
  OK: CheckCircle2,
  WARNING: AlertTriangle,
  CRITICAL: AlertOctagon,
  NO_DATA: HelpCircle,
};

export interface DashboardSignal extends SortableSignal, Omit<DisplaySignal, "isNew" | "devContextNote"> {
  type: string;
}

export interface OperationsBlockProps {
  stale: boolean;
  /** Снимка ещё не было ни разу: это не авария, а не запущенный мониторинг. */
  neverCollected: boolean;
  nodes: { key: NodeKey; state: NodeState }[];
  staleSyntheticTitle: string | null;
  signals: DashboardSignal[];
  previousLastViewedAt: Date | null;
  canResolve: boolean;
  now: Date;
  /** Server-computed via isProductionAppEnv() — never inferred client-side. */
  isDev: boolean;
}

/**
 * Incidents right under «Сделать сегодня». When all is well it is one line;
 * acknowledge/snooze/ADMIN-only resolve and signal ordering are unchanged.
 */
export function OperationsBlock({
  stale,
  neverCollected,
  nodes,
  staleSyntheticTitle,
  signals,
  previousLastViewedAt,
  canResolve,
  now,
  isDev,
}: OperationsBlockProps) {
  const sortedSignals = sortSignals(signals, previousLastViewedAt);
  const isEmpty = isHealthyEmpty(stale, sortedSignals.length, !!staleSyntheticTitle);
  const visibleSignalTypes = signals.map((s) => s.type);

  const broken = stale ? [] : nodes.filter(
    (node) => node.state !== "OK" && !isIndexabilityDevExpected(node.key, node.state, isDev, visibleSignalTypes),
  );

  return (
    <section aria-label="Состояние системы" className="space-y-3">
      {broken.length > 0 && <div className="flex flex-wrap gap-2">
        {broken.map((node) => {
          const style = NODE_STATE_STYLE[node.state];
          const Icon = NODE_ICON[node.state];
          return (
            <div key={node.key} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 ${style.bg} ${style.border}`}>
              <span className="text-sm font-semibold text-gray-800">{NODE_KEY_DISPLAY_LABEL[node.key]}</span>
              <span className={`inline-flex items-center gap-1 text-sm ${style.text}`}>
                <Icon className="w-4 h-4" aria-hidden="true" />
                {NODE_STATE_LABEL[node.state]}
              </span>
            </div>
          );
        })}
      </div>}

      {neverCollected ? (
        <p className="flex items-center gap-2 text-sm text-[#6F675F]">
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          Мониторинг не запущен: данных о системе нет.
        </p>
      ) : staleSyntheticTitle ? (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-red-900">
            <AlertOctagon className="h-4 w-4" aria-hidden="true" />
            {staleSyntheticTitle}
          </p>
          <p className="mt-1 text-sm text-red-700">Состояние системы неизвестно, пока снимок не обновится.</p>
        </div>
      ) : isEmpty && broken.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-green-800">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Система работает
        </p>
      ) : null}

      {sortedSignals.length > 0 && (
          <div className="space-y-3">
            {sortedSignals.map((signal) => (
              <OperationsSignalCard
                key={signal.id}
                now={now}
                canResolve={canResolve}
                signal={{
                  id: signal.id,
                  severity: signal.severity,
                  title: signal.title,
                  summary: signal.summary,
                  detailsUrl: signal.detailsUrl,
                  openedAt: signal.openedAt,
                  acknowledgedAt: signal.acknowledgedAt,
                  release: signal.release,
                  isNew: isSignalNew(signal, previousLastViewedAt),
                  devContextNote: isDevExpectedNoindexSignal(signal.type, isDev)
                    ? { heading: DEV_EXPECTED_SIGNAL_HEADING, body: DEV_EXPECTED_SIGNAL_BODY }
                    : null,
                }}
              />
            ))}
          </div>
      )}
    </section>
  );
}
