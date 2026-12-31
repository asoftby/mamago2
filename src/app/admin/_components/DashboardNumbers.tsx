import { periodLabel, resolveAdminPeriod, type AdminPeriodParams } from "@/lib/admin/dashboardPeriod";
import { MIN_RATE_SAMPLE } from "@/lib/admin/rateSample";
import { getDashboardStats } from "@/server/admin/getDashboardStats";
import { ANALYTICS_TIME_ZONE } from "@/server/services/analytics/metricDefinitions";
import { PeriodChips } from "./PeriodChips";
import { TrafficChart } from "./TrafficChart";

function Tiles({ title, heading, items, note }: {
  title: string;
  /** Заголовок виден; без него название только для чтения с экрана. */
  heading?: boolean;
  items: { label: string; value: number; added?: number }[];
  note?: string;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      {heading ? <h2 className="t-section text-[#141210]">{title}</h2> : null}
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="flex flex-col-reverse justify-end gap-1 rounded-2xl bg-[#F6F1E9] p-3">
            <dt className="text-sm leading-tight text-[#6F675F]">{item.label}</dt>
            <dd className="flex items-baseline gap-2 t-page font-semibold tabular-nums text-[#141210]">
              {item.value.toLocaleString("ru-RU")}
              {item.added ? (
                <span className="text-sm font-medium text-[#1E7A46]">+{item.added.toLocaleString("ru-RU")}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {note ? <p className="text-xs text-[#6F675F]">{note}</p> : null}
    </section>
  );
}

const RETENTION_LABEL: Record<number, string> = {
  1: "Назавтра", 7: "На 7-й день", 14: "На 14-й день", 30: "На 30-й день",
};

/** Процент — только когда людей достаточно; «из скольких» видно всегда. */
function Retention({ rows, dates }: { rows: { day: number; total: number; back: number }[]; dates: string }) {
  return (
    <section aria-labelledby="admin-retention" className="space-y-3">
      <h2 id="admin-retention" className="t-section text-[#141210]">Возвращаются · {dates}</h2>
      <dl className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
        {rows.map((row) => (
          <div key={row.day} className="flex min-h-[48px] items-center justify-between gap-3 px-4">
            <dt className="text-sm text-[#141210]">{RETENTION_LABEL[row.day]}</dt>
            <dd className="flex items-baseline gap-2 tabular-nums">
              {row.total > 0 ? <span className="text-sm text-[#6F675F]">{row.back} из {row.total}</span> : null}
              <span className="text-base font-semibold text-[#141210]">
                {row.total >= MIN_RATE_SAMPLE ? `${Math.round((row.back / row.total) * 100)}%` : "—"}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-[#6F675F]">
        Зарегистрированные, у кого этот день пришёлся на выбранные даты. Процент — от {MIN_RATE_SAMPLE} человек.
      </p>
    </section>
  );
}

/** Показатели, трафик и накопленное за один выбранный период. */
export async function DashboardNumbers({ params }: { params: AdminPeriodParams }) {
  const current = resolveAdminPeriod(params, new Date(), ANALYTICS_TIME_ZONE);
  const stats = await getDashboardStats(current.from, current.to).catch((error) => {
    console.error("[admin] Failed to load dashboard numbers", error);
    return null;
  });
  const dates = periodLabel(current.from, current.to);

  return (
    <>
      <PeriodChips current={current} />
      {stats ? (
        <>
          <Tiles title="Показатели за период" items={stats.key} />
          <Retention rows={stats.retention} dates={dates} />
          <TrafficChart key={`${current.from}:${current.to}`} points={stats.traffic} step={stats.step} dates={dates} />
          <Tiles
            title={`Накоплено · ${dates}`}
            heading
            items={stats.totals}
            note={`Всего на ${periodLabel(current.to, current.to)}, зелёным — прибавка за выбранные даты. Цифры обновляются раз в 10 минут.`}
          />
        </>
      ) : <p role="alert" className="text-sm text-[#9B1C31]">Цифры не загрузились.</p>}
    </>
  );
}
