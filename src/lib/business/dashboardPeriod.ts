import type { DashboardPeriod } from "@/server/services/business/businessWorkspace.service";

const LABELS: Record<DashboardPeriod, string> = {
  today: "за сегодня", yesterday: "за вчера", week: "за 7 дней", month: "за месяц", quarter: "за квартал",
};

export type DashboardPeriodSelection = {
  period: DashboardPeriod;
  /** Только для своего промежутка. */
  dateRange?: { start: Date; end: Date };
  label: string;
};

/** Период из адреса страницы. Неверное значение не ломает главную: показываем неделю. */
export function parseDashboardPeriod(query: { period?: string; from?: string; to?: string }): DashboardPeriodSelection {
  if (query.period === "custom" && query.from && query.to) {
    const start = new Date(`${query.from}T00:00:00+03:00`);
    const end = new Date(`${query.to}T23:59:59.999+03:00`);
    if (start <= end) {
      const day = (date: Date) => date.toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "Europe/Minsk" });
      return { period: "week", dateRange: { start, end }, label: `${day(start)} — ${day(end)}` };
    }
  }
  const period = query.period && Object.hasOwn(LABELS, query.period) ? (query.period as DashboardPeriod) : "week";
  return { period, label: LABELS[period] };
}
