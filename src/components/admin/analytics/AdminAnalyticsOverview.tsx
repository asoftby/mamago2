"use client";

import { useEffect, useMemo, useState } from "react";
import { formatAdminDateRange } from "@/lib/admin/formatRu";
import type {
  AnalyticsProductKpis,
  AnalyticsOverviewFilters,
  AnalyticsOverviewResult,
} from "@/lib/analytics/adminOverviewTypes";
import { AdminAnalyticsOverviewSkeleton } from "./AdminAnalyticsOverviewSkeleton";

function buildQuery(filters: AnalyticsOverviewFilters): string {
  const q = new URLSearchParams();
  q.set("dateRange", filters.dateRange);
  q.set("entity", filters.entity);
  q.set("vertical", filters.vertical);
  q.set("city", filters.city);
  q.set("segment", filters.segment);
  q.set("childAgeBand", filters.childAgeBand);
  return q.toString();
}

function formatPct(x: number | null): string {
  return x == null ? "—" : `${(x * 100).toFixed(1)}%`;
}

function formatRangeLabel(isoStart: string, isoEnd: string): string {
  return formatAdminDateRange(isoStart, isoEnd);
}

function KpiCard({
  label,
  value,
  subtitle,
}: {
  label: string;
  value: string | number;
  subtitle?: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <p className="text-xs text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">
        {value}
      </p>
      {subtitle ? (
        <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>
      ) : null}
    </div>
  );
}

export function AdminAnalyticsOverview({
  filters,
  productKpis,
}: {
  filters: AnalyticsOverviewFilters;
  productKpis: AnalyticsProductKpis;
}) {
  const [data, setData] = useState<AnalyticsOverviewResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const queryKey = useMemo(() => buildQuery(filters), [filters]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/admin/analytics/overview?${queryKey}`,
          { credentials: "include", signal: controller.signal },
        );
        const payload = (await res.json()) as
          | AnalyticsOverviewResult
          | { error?: string };
        if (!res.ok) {
          throw new Error(
            "error" in payload && payload.error
              ? payload.error
              : `HTTP ${res.status}`,
          );
        }
        if (!cancelled) {
          setData(payload as AnalyticsOverviewResult);
        }
      } catch (e) {
        if (!cancelled) {
          setData(null);
          setError(e instanceof Error ? e.message : "Не удалось загрузить данные");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [queryKey]);

  if (loading) {
    return <AdminAnalyticsOverviewSkeleton />;
  }
  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        {error}
      </div>
    );
  }
  if (!data) {
    return null;
  }

  const maxDaily = Math.max(
    1,
    ...data.dailySeries.map((d) => Math.max(d.pageViews, d.opens)),
  );

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500">
        {formatRangeLabel(data.range.start, data.range.end)}
      </p>

      <section>
        <h2 className="mb-1 text-sm font-semibold text-gray-900">Ключевые показатели продукта</h2>
        <p className="mb-3 text-xs text-gray-500">По всей платформе, независимо от фильтров выше. Данные из готового снимка дашборда{productKpis.generatedAt ? `, обновлено ${new Date(productKpis.generatedAt).toLocaleString("ru-RU", { timeZone: "Europe/Minsk" })}` : " — снимок отсутствует или устарел"}.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard label="Планирующие семьи (WPF)" value={productKpis.northStar.wpf?.toLocaleString("ru-RU") ?? "—"} subtitle="Аккаунты с плановым действием за 7 дней" />
          <KpiCard label="Возврат W1" value={formatPct(productKpis.habit.w1)} subtitle="Планирование на следующей неделе" />
          <KpiCard label="Возврат W4" value={formatPct(productKpis.habit.w4)} subtitle="Планирование через 4 недели" />
          <KpiCard label="Привычка" value={formatPct(productKpis.habit.habit3of4)} subtitle="Планируют в 3 из 4 недель" />
        </div>
      </section>
      <div>
        <h2 className="mb-3 text-sm font-semibold text-gray-900">
          Метрики за выбранный период
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard
            label="Визиторы"
            value={data.visitors.toLocaleString("ru-RU")}
            subtitle={`Активные профили: ${data.profilesActiveInRange.toLocaleString("ru-RU")}`}
          />
          <KpiCard
            label="Устройства"
            value={data.devices.toLocaleString("ru-RU")}
            subtitle="Браузеры (не сессии)"
          />
          <KpiCard label="Просмотры страниц" value={data.pageViews.toLocaleString("ru-RU")} />
          <KpiCard label="Показы в ленте" value={data.feedImpressions.toLocaleString("ru-RU")} />
          <KpiCard label="Открытия" value={data.opens.toLocaleString("ru-RU")} />
          <KpiCard label="Сохранения" value={data.saves.toLocaleString("ru-RU")} />
          <KpiCard
            label="Добавления в план"
            value={data.planAdds.toLocaleString("ru-RU")}
          />
          <KpiCard
            label="Переходы к партнёру"
            value={data.ctaClicks.toLocaleString("ru-RU")}
          />
          <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-600">Конверсии</p>
            <p className="mt-0.5 text-[11px] text-gray-400">
              Доля людей, открывших карточку и затем сохранивших / добавивших в план / перешедших к партнёру.
            </p>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex justify-between gap-2 tabular-nums">
                <dt className="text-gray-500">Сохранили</dt>
                <dd className="font-medium text-gray-900">
                  {formatPct(data.saveRate)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <dt className="text-gray-500">В план</dt>
                <dd className="font-medium text-gray-900">
                  {formatPct(data.planRate)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <dt className="text-gray-500">К партнёру</dt>
                <dd className="font-medium text-gray-900">
                  {formatPct(data.clickRate)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-gray-900">Воронка</h3>
          <p className="mb-4 text-[11px] text-gray-500">
            Уникальные люди. «Открыли» — от видевших; остальное — от открывших.
          </p>
          <div className="space-y-3">
            {data.funnel.map((step) => (
              <div key={step.key} className="flex items-center gap-3">
                <span className="w-14 shrink-0 text-xs tabular-nums text-gray-500">
                  {step.percentOfTop.toFixed(1)}%
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className="h-9 max-w-full rounded-lg bg-primary/15 transition-[width]"
                    style={{ width: `${Math.min(100, step.percentOfTop)}%` }}
                  />
                </div>
                <span className="w-32 shrink-0 text-right text-xs text-gray-600">
                  {step.label}{" "}
                  <span className="font-medium text-gray-900">
                    {step.count.toLocaleString("ru-RU")}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-gray-900">
            Просмотры и открытия по дням
          </h3>
          <div className="flex h-[180px] items-end justify-between gap-1 rounded-xl bg-muted/20 px-2 pb-1 pt-2">
            {data.dailySeries.map((d) => (
              <div
                key={d.date}
                className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-end gap-1"
                title={`${d.date}: просмотры страниц ${d.pageViews}, открытия ${d.opens}`}
              >
                <div className="flex h-[140px] w-full items-end justify-center gap-0.5">
                  <div
                    className="w-1/2 max-w-[8px] rounded-t-sm bg-primary/60"
                    style={{
                      height: `${Math.max(2, (d.pageViews / maxDaily) * 100)}%`,
                    }}
                  />
                  <div
                    className="w-1/2 max-w-[8px] rounded-t-sm bg-amber-500/70"
                    style={{
                      height: `${Math.max(2, (d.opens / maxDaily) * 100)}%`,
                    }}
                  />
                </div>
                <span className="max-w-full truncate text-[10px] leading-tight text-muted-foreground">
                  {d.day}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-gray-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-sm bg-primary/60" />
              Просмотры страниц
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-sm bg-amber-500/70" />
              Открытия
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-gray-900">
            Популярные разделы
          </h3>
          <ul className="space-y-3">
            {data.topVerticals.length === 0 ? (
              <li className="text-sm text-gray-500">Нет данных</li>
            ) : (
              data.topVerticals.map((row) => (
                <li
                  key={row.label}
                  className="flex items-center justify-between gap-3 border-b border-gray-50 pb-3 text-sm last:border-0 last:pb-0"
                >
                  <span className="min-w-0 truncate text-gray-800">
                    {row.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-gray-600">
                    {row.count.toLocaleString("ru-RU")}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-gray-900">
            Популярные публикации
          </h3>
          <ul className="space-y-3">
            {data.topEntities.length === 0 ? (
              <li className="text-sm text-gray-500">Нет данных</li>
            ) : (
              data.topEntities.map((row) => (
                <li
                  key={`${row.label}-${row.sublabel ?? ""}`}
                  className="flex items-start justify-between gap-3 border-b border-gray-50 pb-3 text-sm last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-gray-800">{row.label}</p>
                    {row.sublabel ? (
                      <p className="truncate font-mono text-xs text-gray-500">
                        {row.sublabel}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 tabular-nums text-gray-600">
                    {row.count.toLocaleString("ru-RU")}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
