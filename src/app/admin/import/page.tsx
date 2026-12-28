import Link from "next/link";
import { prismaBase } from "@/lib/prisma";
import type { ImportEntityType, ImportRunStatus } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";
import { formatImportEntity, importEntityBadgeClasses, runStatusClasses, runStatusLabels } from "./_lib/import-admin-ui";
import { TableContainer } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { AdminStats } from "@/components/admin/AdminStats";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ImportDashboardRecentRun = {
  id: string;
  createdAt: Date;
  status: ImportRunStatus;
  source: {
    id: string;
    name: string;
    defaultEntity: ImportEntityType | null;
  };
};

type ImportDashboardDb = {
  importSource?: {
    count: (args: unknown) => Promise<number>;
  };
  importRun?: {
    count: (args: unknown) => Promise<number>;
    findMany: (args: unknown) => Promise<ImportDashboardRecentRun[]>;
  };
  importReviewTask?: {
    count: (args: unknown) => Promise<number>;
  };
  importedRecord?: {
    groupBy: (args: unknown) => Promise<Array<{ runId: string | null; _count: { _all: number } }>>;
  };
  $queryRaw: <T = unknown>(query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => Promise<T>;
};

function getImportDashboardDb(): ImportDashboardDb {
  return prismaBase as unknown as ImportDashboardDb;
}

/** Границы «сегодня» в локальной TZ процесса — как раньше при isToday(parsed appliedAt). */
function getLocalDayRange(): { dayStart: Date; nextDayStart: Date } {
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const nextDayStart = new Date(dayStart);
  nextDayStart.setDate(nextDayStart.getDate() + 1);
  return { dayStart, nextDayStart };
}

async function countAppliedToday(): Promise<number> {
  const db = getImportDashboardDb();
  const { dayStart, nextDayStart } = getLocalDayRange();
  try {
    const rows = await db.$queryRaw<[{ c: bigint }]>(
      Prisma.sql`
        SELECT COUNT(*)::bigint AS c
        FROM "ImportedRecord"
        WHERE ("publishedPlaceId" IS NOT NULL OR "publishedActivityId" IS NOT NULL)
          AND "applyResult" IS NOT NULL
          AND ("applyResult"->>'appliedAt') IS NOT NULL
          AND ("applyResult"->>'appliedAt')::timestamptz >= ${dayStart}
          AND ("applyResult"->>'appliedAt')::timestamptz < ${nextDayStart}
      `,
    );
    return Number(rows[0]?.c ?? 0);
  } catch (e) {
    console.error("import dashboard: countAppliedToday failed:", e);
    return 0;
  }
}

async function getDashboardData() {
  const db = getImportDashboardDb();
  const hasImportDelegates =
    Boolean(db.importSource) &&
    Boolean(db.importRun) &&
    Boolean(db.importReviewTask) &&
    Boolean(db.importedRecord);

  if (!hasImportDelegates) {
    return {
      allSources: 0,
      activeSources: 0,
      inactiveSources: 0,
      runsToday: 0,
      failedRunsToday: 0,
      pendingReview: 0,
      appliedToday: await countAppliedToday(),
      recentRuns: [],
      pendingByRunId: new Map<string, number>(),
      appliedByRunId: new Map<string, number>(),
      importRuntimeReady: false,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [allSources, activeSources, inactiveSources, runsToday, failedRunsToday, pendingReview, recentRuns, appliedToday] =
    await Promise.all([
      db.importSource!.count({ where: { archivedAt: null } }),
      db.importSource!.count({ where: { isActive: true, archivedAt: null } }),
      db.importSource!.count({ where: { isActive: false, archivedAt: null } }),
      db.importRun!.count({ where: { createdAt: { gte: today }, isArchived: false } }),
      db.importRun!.count({ where: { status: "FAILED", createdAt: { gte: today }, isArchived: false } }),
      db.importReviewTask!.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] } } }),
      db.importRun!.findMany({
        where: { isArchived: false },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          source: { select: { id: true, name: true, defaultEntity: true } },
        },
      }),
      countAppliedToday(),
    ]);

  const runIds = recentRuns.map((r) => r.id);
  let pendingByRunId = new Map<string, number>();
  let appliedByRunId = new Map<string, number>();

  if (runIds.length > 0) {
    const [pendingGroups, appliedGroups] = await Promise.all([
      db.importedRecord!.groupBy({
        by: ["runId"],
        where: { runId: { in: runIds }, reviewStatus: "PENDING" },
        _count: { _all: true },
      }),
      db.importedRecord!.groupBy({
        by: ["runId"],
        where: {
          runId: { in: runIds },
          applyResult: { not: Prisma.DbNull },
        },
        _count: { _all: true },
      }),
    ]);

    pendingByRunId = new Map(
      pendingGroups
        .filter((g): g is typeof g & { runId: string } => g.runId != null)
        .map((g) => [g.runId, g._count._all]),
    );
    appliedByRunId = new Map(
      appliedGroups
        .filter((g): g is typeof g & { runId: string } => g.runId != null)
        .map((g) => [g.runId, g._count._all]),
    );
  }

  return {
    allSources,
    activeSources,
    inactiveSources,
    runsToday,
    failedRunsToday,
    pendingReview,
    appliedToday,
    recentRuns,
    pendingByRunId,
    appliedByRunId,
    importRuntimeReady: true,
  };
}

export default async function ImportDashboardPage() {
  const dashboard = await getDashboardData();

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Button asChild className="w-fit"><Link href="/admin/import/sources">Добавить источник</Link></Button>

      {!dashboard.importRuntimeReady && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="text-sm font-semibold text-amber-950">Импорт временно недоступен в этой сборке</div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-amber-900">
            Экран открыт в безопасном режиме: import-модели сейчас не подключены в Prisma client, поэтому статистика и
            история запусков временно пустые. Навигация по разделу остаётся доступной, а страницы больше не падают с
            server error.
          </p>
        </div>
      )}

      <AdminStats items={[
        { label: "Нужно проверить", value: dashboard.pendingReview, href: "/admin/import/review", alert: dashboard.pendingReview > 0 },
        { label: "Активные источники", value: dashboard.activeSources, href: "/admin/import/sources" },
        { label: "Прогоны сегодня", value: dashboard.runsToday, href: "/admin/import/runs" },
        { label: "С ошибкой сегодня", value: dashboard.failedRunsToday, href: "/admin/import/runs", alert: dashboard.failedRunsToday > 0 },
      ]} />

        <section className="rounded-2xl border border-gray-200 bg-white">
          <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-700">Последние прогоны</h3>
                          </div>
            <Link href="/admin/import/runs" className="text-sm font-medium text-blue-600 hover:underline">
              Все прогоны
            </Link>
          </div>
          {dashboard.recentRuns.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-gray-500">Пока не было ни одного прогона.</div>
          ) : (
            <TableContainer
              minWidthClassName="min-w-[560px]"
              scrollLabel="Последние прогоны импорта, прокручивается по горизонтали"
            >
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr className="border-b border-gray-200">
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Источник</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Статус</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Результат</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Когда</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {dashboard.recentRuns.map((run) => {
                    const reviewCount = dashboard.pendingByRunId.get(run.id) ?? 0;
                    const appliedCount = dashboard.appliedByRunId.get(run.id) ?? 0;

                    return (
                      <tr key={run.id} className="hover:bg-gray-50">
                        <td className="px-4 py-4">
                          <div className="font-medium text-gray-900">{run.source.name}</div>
                          {run.source.defaultEntity && (
                            <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${importEntityBadgeClasses[run.source.defaultEntity]}`}>
                              {formatImportEntity(run.source.defaultEntity)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${runStatusClasses[run.status]}`}>
                            {runStatusLabels[run.status]}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-xs text-gray-600">
                          <div>На разбор: {reviewCount}</div>
                          <div className="mt-1">Создано сущностей: {appliedCount}</div>
                        </td>
                        <td className="px-4 py-4 text-xs text-gray-600">
                          <Link href={`/admin/import/runs/${run.id}`} className="font-medium text-blue-600 hover:underline">
                            {formatDistanceToNow(run.createdAt, { addSuffix: true, locale: ru })}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableContainer>
          )}
        </section>
    </div>
  );
}
