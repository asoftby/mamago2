import type { PublicationCtaBreakdownRow } from "@/lib/analytics/analyticsContentPerformanceTypes";

/** Подписи действий для бизнеса; незнакомое действие остаётся с общей подписью. */
const ACTION_LABELS: Record<string, string> = { call: "Просмотр телефона", instagram: "Просмотр Instagram", website: "Переход на сайт", buy: "Переход к покупке билета", book: "Нажатие «Записаться»" };

export type StatisticsRow = { label: string; value: number };
export type ActionRow = StatisticsRow & { action: string };

/** Нажатия по видам: одна строка на действие. Один список для аналитики и статистики публикации. */
export function actionRows(actions: ReadonlyArray<{ action: string | null; label: string; count: number }>): ActionRow[] {
  const rows = new Map<string, ActionRow>();
  for (const { action, label, count } of actions) {
    if (!action) continue;
    const row = rows.get(action) ?? { action, label: ACTION_LABELS[action] ?? label, value: 0 };
    row.value += count;
    rows.set(action, row);
  }
  return [...rows.values()].sort((a, b) => b.value - a.value);
}

/** Список действий в статистике. Один для периода и для сравнения «до / во время». */
export function statisticsRows(
  counts: { planAdds: number; saves: number },
  requests: number,
  actions: readonly PublicationCtaBreakdownRow[],
): StatisticsRow[] {
  return [
    { label: "Добавили в план", value: counts.planAdds },
    { label: "Сохранили в идеи", value: counts.saves },
    { label: "Получено заявок", value: requests },
    ...actionRows(actions),
  ];
}
