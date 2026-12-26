import type { ReactNode } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { statisticsRows } from "@/lib/business/statisticsRows";
import type { PromotionPeriod } from "@/server/services/promotion/boostPerformance.service";

function formatNumber(value: number) {
  return new Intl.NumberFormat("ru-RU").format(value);
}

function formatDuration(durationMs: number) {
  const hours = Math.max(Math.round(durationMs / (60 * 60 * 1000)), 0);
  if (hours < 24) return `${hours} ч`;

  const days = Math.round(hours / 24);
  const suffix =
    days % 10 === 1 && days % 100 !== 11
      ? "день"
      : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14)
        ? "дня"
        : "дней";
  return `${days} ${suffix}`;
}

// Сколько ещё идёт продвижение: до двух суток в часах, дальше в днях.
function formatRemaining(period: PromotionPeriod) {
  const leftMs = Math.max(period.durationMs - period.elapsedMs, 0);
  const hours = Math.ceil(leftMs / (60 * 60 * 1000));
  return `Осталось ${hours <= 48 ? `${hours} ч` : formatDuration(leftMs)}`;
}

/** Те же строки, что в статистике, в две колонки: равный период до продвижения и само продвижение. */
function comparisonRows(period: PromotionPeriod) {
  const rows = (metrics: PromotionPeriod["metrics"], requests: number, actions: PromotionPeriod["actions"]) => [
    { label: "Показы", value: metrics.views },
    { label: "Просмотры", value: metrics.opens },
    ...statisticsRows(metrics, requests, actions),
  ];
  const before = new Map(rows(period.baselineMetrics, period.baselineRequests, period.baselineActions).map(r => [r.label, r.value]));
  const during = new Map(rows(period.metrics, period.requests, period.actions).map(r => [r.label, r.value]));
  return [...new Set([...during.keys(), ...before.keys()])]
    .map(label => ({ label, before: before.get(label) ?? 0, during: during.get(label) ?? 0 }));
}

function Change({ before, during }: { before: number; during: number }) {
  const change = before > 0 ? Math.round(((during - before) / before) * 100) : 0;
  if (change === 0) return null;
  return <span className={"block text-[13px] font-normal " + (change > 0 ? "text-[#1E7A46]" : "text-[#9B1C31]")}>{change > 0 ? "+" : ""}{change}%</span>;
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_3.5rem_5rem] items-center gap-3";

function PeriodCard({
  period,
  index,
  repeatPromotionHref,
}: {
  period: PromotionPeriod;
  index: number;
  repeatPromotionHref?: string;
}) {
  const dateRange = `${format(period.startAt, "d MMMM", { locale: ru })} — ${format(period.endAt, "d MMMM", { locale: ru })}`;

  return (
    <article>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-[#141210]">
              {index === 0 ? "Последнее продвижение" : `Продвижение ${index + 1}`}
            </h4>
            {period.isActive ? (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950">
                <Zap className="mr-1 h-3 w-3 fill-amber-400 text-amber-500 motion-safe:animate-[pulse_1.8s_ease-in-out_infinite] motion-reduce:animate-none" />
                Активно
              </span>
            ) : (
              <span className="inline-flex rounded-full border border-[#ECE6DD] bg-[#FBF8F4] px-2.5 py-1 text-[11px] font-medium text-[#5C544B]">
                Завершено
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#6F675F]">{dateRange} · {formatDuration(period.durationMs)}</p>
          {period.isActive ? <p className="mt-1 text-xs text-amber-800">{formatRemaining(period)}</p> : null}
        </div>
        {index === 0 && !period.isActive && repeatPromotionHref ? (
          <Link
            href={repeatPromotionHref}
            className="inline-flex h-9 items-center rounded-[18px] border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-950 transition hover:bg-amber-100"
          >
            <Zap className="mr-1.5 h-4 w-4 fill-amber-400 text-amber-500" />
            Продвинуть снова
          </Link>
        ) : null}
      </div>

      <table className="mt-3 block text-[15px] text-[#141210]">
        <thead className="block text-[13px] text-[#6F675F]">
          <tr className={COLUMNS}>
            <th className="font-normal"><span className="sr-only">Показатель</span></th>
            <th className="text-right font-normal">До</th>
            <th className="text-right font-normal">Во время</th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-[#ECE6DD]">
          {comparisonRows(period).map(({ label, before, during }) => (
            <tr key={label} className={COLUMNS + " py-3"}>
              <th scope="row" className="text-left font-normal">{label}</th>
              <td className="text-right tabular-nums text-[#6F675F]">{formatNumber(before)}</td>
              <td className="text-right text-[20px] font-semibold tabular-nums">{formatNumber(during)}<Change before={before} during={during} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[13px] text-[#6F675F]">«До» — такой же по длине период перед продвижением.</p>
    </article>
  );
}

export function PromotionResultsSection({
  periods,
  repeatPromotionHref,
  startIndex = 0,
  hideHeading = false,
  emptyAction,
}: {
  periods: PromotionPeriod[];
  repeatPromotionHref?: string;
  startIndex?: number;
  /** Заголовок уже есть у внешнего блока. */
  hideHeading?: boolean;
  emptyAction?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      {hideHeading ? null : <div>
        <h3 className="text-sm font-semibold text-[#3A342E]">Результаты продвижения</h3>
        <p className="mt-1 text-xs text-[#6F675F]">
          Реальные действия пользователей за каждый период Boost. Сравнение использует равный период непосредственно до продвижения.
        </p>
      </div>}

      {periods.length > 0 ? (
        <div className="space-y-6 divide-y divide-[#ECE6DD] [&>*+*]:pt-6">
          {periods.map((period, index) => (
            <PeriodCard
              key={period.id}
              period={period}
              index={startIndex + index}
              repeatPromotionHref={repeatPromotionHref}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-[22px] border border-dashed border-[#ECE6DD] bg-white px-5 py-6 text-sm text-[#5C544B]">
          <p className="text-center">Продвижения ещё не было</p>
          {emptyAction}
        </div>
      )}
    </section>
  );
}
