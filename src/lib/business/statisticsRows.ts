import type { PublicationCtaBreakdownRow } from "@/lib/analytics/analyticsContentPerformanceTypes";

/** Подписи действий для бизнеса; незнакомое действие остаётся с общей подписью. */
const ACTION_LABELS: Record<string, string> = { call: "Просмотр телефона", instagram: "Просмотр Instagram", website: "Переход на сайт", book: "Нажатие «Записаться»" };

export type StatisticsRow = { label: string; value: number };

/** Список действий в статистике. Один для периода и для сравнения «до / во время». */
export function statisticsRows(
  counts: { planAdds: number; saves: number; ctaClicks: number },
  requests: number,
  actions: readonly PublicationCtaBreakdownRow[],
): StatisticsRow[] {
  return [
    { label: "Добавили в план", value: counts.planAdds },
    { label: "Сохранили в идеи", value: counts.saves },
    { label: "Нажатия на CTA", value: counts.ctaClicks },
    { label: "Получено заявок", value: requests },
    ...actions.filter(row => row.action && row.action !== "buy")
      .map(row => ({ label: ACTION_LABELS[row.action!] ?? row.label, value: row.count })),
  ];
}
