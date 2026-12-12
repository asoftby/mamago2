"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import type { AnalyticsOverviewFilters } from "@/lib/analytics/adminOverviewTypes";
import type { AnalyticsContentPerformanceResult } from "@/lib/analytics/analyticsContentPerformanceTypes";
import { cn } from "@/lib/utils";
import { TableContainer } from "@/components/ui/table";
import type { BusinessStatsPeriod } from "@/lib/business/publicationAnalyticsRange";
import { PublicationAnalyticsDrawer } from "@/components/analytics/PublicationAnalyticsDrawer";
import { formatAdminDate } from "@/lib/admin/formatRu";
const PublicationStatisticsDialog = lazy(() => import("@/components/business/shared/PublicationStatisticsDialog").then(m => ({ default: m.PublicationStatisticsDialog })));


function buildQuery(
  filters: AnalyticsOverviewFilters,
  extra: Record<string, string>,
): string {
  const q = new URLSearchParams();
  q.set("dateRange", filters.dateRange);
  q.set("entity", filters.entity);
  q.set("vertical", filters.vertical);
  q.set("city", filters.city);
  q.set("segment", filters.segment);
  q.set("childAgeBand", filters.childAgeBand);
  for (const [k, v] of Object.entries(extra)) {
    q.set(k, v);
  }
  return q.toString();
}

function pct(x: number | null): string {
  if (x == null) return "—";
  return `${(x * 100).toFixed(1)}%`;
}

const TABLE_COLUMNS = [
  "title",
  "entityType",
  "vertical",
  "cityName",
  "views",
  "opens",
  "saves",
  "planAdds",
  "ctaClicks",
  "openRate",
  "saveRate",
  "planRate",
  "clickRateVsOpens",
  "clickRateVsPlans",
] as const;

export function AdminAnalyticsContentPerformance({
  filters,
}: {
  filters: AnalyticsOverviewFilters;
}) {
  const [data, setData] = useState<AnalyticsContentPerformanceResult | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<string>("views");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<{
    entityType: string;
    entityId: string;
    title: string;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const q = buildQuery(filters, {
          page: String(page),
          pageSize: "25",
          sortKey,
          sortDir,
        });
        const res = await fetch(
          `/api/admin/analytics/content-performance?${q}`,
          { credentials: "include", signal: controller.signal },
        );
        const json = (await res.json()) as
          | AnalyticsContentPerformanceResult
          | { error?: string };
        if (!res.ok) {
          throw new Error(
            "error" in json && json.error ? json.error : `HTTP ${res.status}`,
          );
        }
        if (!controller.signal.aborted && "performanceTable" in json) {
          setData(json);
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        setData(null);
        setError(e instanceof Error ? e.message : "Не удалось загрузить статистику");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filters, page, sortKey, sortDir]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "title" ? "asc" : "desc");
    }
    setPage(1);
  };

  const openDetails = (row: { entityType: string; entityId: string; title: string }) => {
    setSelected({ entityType: row.entityType, entityId: row.entityId, title: row.title });
    setDrawerOpen(true);
  };

  if (loading && !data) {
    return (
      <p className="text-sm text-gray-500">Загрузка статистики публикаций…</p>
    );
  }
  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        {error}
      </div>
    );
  }
  if (!data) return null;

  const totalPages = Math.max(
    1,
    Math.ceil(data.performanceTotal / data.pageSize),
  );

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500">
        Показы в ленте не включают просмотры страниц. Отношения числа действий могут превышать 100% и не являются конверсиями уникальных пользователей.{" "}
        {formatAdminDate(data.range.start)} —{" "}
        {formatAdminDate(data.range.end)}
        {loading ? " · обновление…" : ""}
      </p>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900">
          Статистика публикаций
        </h2>
        <p className="mt-1 text-xs text-gray-500">
          {data.performanceTotal.toLocaleString("ru-RU")} публикаций с действиями за период. Страница{" "}
          {data.page} из {totalPages}.
        </p>
        <div className="mt-3">
          <TableContainer minWidthClassName="min-w-[1100px]" scrollLabel="Таблица показателей контента, прокручивается по горизонтали">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/90">
                {TABLE_COLUMNS.map((k) => (
                  <th
                    key={k}
                    className="whitespace-nowrap px-2 py-2 font-semibold text-gray-700"
                    aria-sort={sortKey === k ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                  >
                    {["entityType", "vertical", "cityName"].includes(k) ? labelForKey(k) : <button
                      type="button"
                      onClick={() => toggleSort(k)}
                      className={cn(
                        "inline-flex items-center gap-0.5 rounded hover:bg-gray-100",
                        sortKey === k && "text-gray-900",
                      )}
                    >
                      {labelForKey(k)}
                      {sortKey === k ? (sortDir === "asc" ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-50" />}
                    </button>}
                  </th>
                ))}
                <th className="whitespace-nowrap px-2 py-2 font-semibold text-gray-700" />
              </tr>
            </thead>
            <tbody>
              {data.performanceTable.length === 0 && <tr><td colSpan={TABLE_COLUMNS.length + 1} className="p-6 text-center text-gray-500">Нет публикаций с действиями за выбранный период</td></tr>}
              {data.performanceTable.map((row) => (
                <tr
                  key={`${row.entityType}-${row.entityId}`}
                  className="cursor-pointer border-b border-gray-100 hover:bg-gray-50/80"
                  onClick={() => openDetails(row)}
                >
                  <td className="max-w-[200px] truncate px-2 py-1.5 font-medium text-gray-900">
                    {row.title}
                  </td>
                  <td className="px-2 py-1.5 text-gray-700">{entityLabel(row.entityType)}</td>
                  <td className="px-2 py-1.5 text-gray-600">
                    {row.vertical ? verticalLabel(row.vertical) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-gray-600">
                    {row.cityName ?? "—"}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">{row.views}</td>
                  <td className="px-2 py-1.5 tabular-nums">{row.opens}</td>
                  <td className="px-2 py-1.5 tabular-nums">{row.saves}</td>
                  <td className="px-2 py-1.5 tabular-nums">{row.planAdds}</td>
                  <td className="px-2 py-1.5 tabular-nums">{row.ctaClicks}</td>
                  <td className="px-2 py-1.5 tabular-nums">{pct(row.openRate)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{pct(row.saveRate)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{pct(row.planRate)}</td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {pct(row.clickRateVsOpens)}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {pct(row.clickRateVsPlans)}
                  </td>
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDetails(row);
                      }}
                      className="whitespace-nowrap rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-600 transition-colors hover:bg-gray-100"
                    >
                      Подробнее
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableContainer>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            Назад
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            Далее
          </button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ComparisonBlock
          title="По типам публикаций"
          label={entityLabel}
          rows={data.entityTypeComparison}
        />
        <ComparisonBlock
          title="По разделам"
          label={verticalLabel}
          rows={data.verticalComparison}
        />
      </div>

      {drawerOpen && selected && (selected.entityType === "EVENT" || selected.entityType === "OFFER" || selected.entityType === "PLACE") ? (
        <Suspense fallback={<p role="status" className="text-sm text-gray-500">Загрузка статистики…</p>}>
          <PublicationStatisticsDialog
            key={selected.entityType + ":" + selected.entityId}
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            title={selected.title}
            entityType={selected.entityType}
            entityId={selected.entityId}
            viewer="admin"
            initialSelection={{ period: ({ today: "today", "7d": "week", "30d": "month", "90d": "quarter", "1y": "year" } satisfies Record<string, BusinessStatsPeriod>)[filters.dateRange] }}
            fullPublicationNotice={Boolean(filters.city || filters.segment || filters.childAgeBand || filters.vertical !== "all")}
          />
        </Suspense>
      ) : (
        <PublicationAnalyticsDrawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          publication={selected}
          filters={{ dateRange: filters.dateRange, city: filters.city }}
          fetchBasePath="/api/admin/analytics/content-performance"
        />
      )}
    </div>
  );
}

function labelForKey(k: string): string {
  const m: Record<string, string> = {
    title: "Название",
    entityType: "Тип",
    vertical: "Раздел",
    cityName: "Город",
    views: "Показы в ленте",
    opens: "Открытия",
    saves: "Сохранения",
    planAdds: "В план",
    ctaClicks: "Переходы к партнёру",
    openRate: "Откр./показы",
    saveRate: "Сохр./откр.",
    planRate: "План/сохр.",
    clickRateVsOpens: "Переходы/откр.",
    clickRateVsPlans: "Переходы/план",
  };
  return m[k] ?? k;
}

function entityLabel(key: string) {
  return ({ EVENT: "Событие", PLACE: "Место", OFFER: "Предложение", ROUTE: "Маршрут", ARTICLE: "Статья" } as Record<string, string>)[key] ?? key;
}

function verticalLabel(key: string) {
  return ({ CITY: "Город", TRAVEL: "Путешествия", BIRTHDAY: "Праздники", EDUCATION: "Занятия", WEEKEND: "Выходные", SEASONAL: "Сезонное" } as Record<string, string>)[key] ?? key;
}

function ComparisonBlock({
  title,
  rows,
  label,
}: {
  title: string;
  label: (key: string) => string;
  rows: AnalyticsContentPerformanceResult["entityTypeComparison"];
}) {
  const maxV = Math.max(1, ...rows.map((r) => r.views));
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
      <div className="mt-3 space-y-3">
        {rows.length === 0 ? (
          <p className="text-xs text-gray-500">Нет данных</p>
        ) : (
          rows.map((r) => (
            <div key={r.key}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-gray-800">{label(r.key)}</span>
                <span className="tabular-nums text-gray-600">
                  показы {r.views} · сохр. {pct(r.saveRate)}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-muted/50">
                <div
                  className="bg-primary/60"
                  style={{ width: `${(r.views / maxV) * 100}%` }}
                />
              </div>
              <p className="mt-0.5 text-[10px] text-gray-500">
                открытия {r.opens} · сохранения {r.saves} · в план {r.planAdds} · переходы{" "}
                {r.ctaClicks} · в план {pct(r.planRate)}
              </p>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
