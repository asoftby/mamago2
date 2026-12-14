/**
 * Продуктовые сегменты (ключи совпадают с SegmentResolverService).
 * Расширяйте каталог и резолвер вместе.
 */
export const SEGMENT_KEYS = [
  "NEW_USER",
  "RETURNING_USER",
  "ACTIVE_USER",
  "DORMANT_USER",
  "BROWSER",
  "SAVER",
  "PLANNER",
  "BUYER_INTENT",
  "LAST_MINUTE",
  "ADVANCE_PLANNER",
  "WEEKEND_ORIENTED",
  "WEEKDAY_ORIENTED",
  "ONE_CHILD",
  "MULTI_CHILD",
  "PREFERS_ACTIVE",
  "PREFERS_EDUCATIONAL",
  "PREFERS_CREATIVE",
  "PREFERS_INDOOR",
  "PREFERS_OUTDOOR",
  "PRICE_SENSITIVE",
] as const;

export type SegmentKey = (typeof SEGMENT_KEYS)[number];

export const SEGMENT_CATALOG: Record<
  SegmentKey,
  { title: string; description: string }
> = {
  NEW_USER: {
    title: "Новые пользователи",
    description:
      "Первая неделя в продукте.",
  },
  RETURNING_USER: {
    title: "Вернувшиеся пользователи",
    description:
      "Вернулись после первого посещения.",
  },
  ACTIVE_USER: {
    title: "Активные за 7 дней",
    description: "Были активны за последние 7 дней.",
  },
  DORMANT_USER: {
    title: "Неактивные 30+ дней",
    description: "Нет значимых действий более 30 дней.",
  },
  BROWSER: {
    title: "Просматривают",
    description: "Много просмотров, мало сохранений.",
  },
  SAVER: {
    title: "Сохраняют",
    description: "Часто сохраняют публикации.",
  },
  PLANNER: {
    title: "Планируют",
    description: "Добавляют публикации в план.",
  },
  BUYER_INTENT: {
    title: "Выраженный интерес к покупке",
    description: "Часто переходят по целевым кнопкам.",
  },
  LAST_MINUTE: {
    title: "Планируют в последний момент",
    description: "Большинство планов на текущий день.",
  },
  ADVANCE_PLANNER: {
    title: "Планируют заранее",
    description: "Составляют планы заранее.",
  },
  WEEKEND_ORIENTED: {
    title: "Ориентированы на выходные",
    description: "Планируют преимущественно выходные.",
  },
  WEEKDAY_ORIENTED: {
    title: "Ориентированы на будни",
    description: "Активнее в будни, чем в выходные.",
  },
  ONE_CHILD: {
    title: "Один ребёнок",
    description: "В профиле указан один ребёнок.",
  },
  MULTI_CHILD: {
    title: "Два ребёнка и более",
    description: "В профиле указано два ребёнка или более.",
  },
  PREFERS_ACTIVE: {
    title: "Активный досуг",
    description: "Выбрали активный темп в предпочтениях.",
  },
  PREFERS_EDUCATIONAL: {
    title: "Образовательный досуг",
    description: "Чаще просматривают образовательные публикации.",
  },
  PREFERS_CREATIVE: {
    title: "Творческий досуг",
    description: "В профиле указано предпочтение творческого досуга.",
  },
  PREFERS_INDOOR: {
    title: "Досуг в помещении",
    description: "Предпочитают досуг дома или в помещении.",
  },
  PREFERS_OUTDOOR: {
    title: "Досуг на улице",
    description: "Предпочитают досуг на улице.",
  },
  PRICE_SENSITIVE: {
    title: "Чувствительные к цене",
    description: "Чаще интересуются предложениями и выгодными условиями.",
  },
};

export function isSegmentKey(s: string): s is SegmentKey {
  return (SEGMENT_KEYS as readonly string[]).includes(s);
}

export function segmentTitle(key: string): string {
  if (isSegmentKey(key)) return SEGMENT_CATALOG[key].title;
  return key.replace(/_/g, " ");
}

export function segmentDescription(key: string): string {
  if (isSegmentKey(key)) return SEGMENT_CATALOG[key].description;
  return "";
}
