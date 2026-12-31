import Link from "next/link";
import type { NodeKey, NodeState } from "@/server/ops/types";
import { OperationsBlock, type DashboardSignal } from "./OperationsBlock";
import { adminPath } from "@/lib/routing/surface";

export interface AdminDashboardShellProps {
  stale: boolean;
  generatedAt: Date | null;
  nodes: { key: NodeKey; state: NodeState }[];
  staleSyntheticTitle: string | null;
  signals: DashboardSignal[];
  previousLastViewedAt: Date | null;
  canResolve: boolean;
  serverNow: Date;
  isDev: boolean;
  /** Очереди, ждущие решения: первыми на экране. */
  today?: React.ReactNode;
  /** Показатели, трафик и накопленное. */
  numbers: React.ReactNode;
}

export function AdminDashboardShell({
  stale,
  generatedAt,
  nodes,
  staleSyntheticTitle,
  signals,
  previousLastViewedAt,
  canResolve,
  serverNow,
  isDev,
  today,
  numbers,
}: AdminDashboardShellProps) {
  return (
    <div className="p-4 sm:p-6 space-y-6">
      <h1 className="t-page">Панель управления</h1>

      <div className="space-y-3">
        {today}
        <OperationsBlock
          stale={stale}
          neverCollected={generatedAt === null}
          nodes={nodes}
          staleSyntheticTitle={staleSyntheticTitle}
          signals={signals}
          previousLastViewedAt={previousLastViewedAt}
          canResolve={canResolve}
          now={serverNow}
          isDev={isDev}
        />
      </div>

      {numbers}

      <Link href={adminPath("/analytics")} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#6F675F]">
        Вся статистика →
      </Link>
    </div>
  );
}
