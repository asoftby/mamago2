/**
 * Human-readable Russian labels for `CTA_CLICK` events' `meta.targetAction`
 * values. Centralized so every admin surface that breaks CTA_CLICK down by
 * action shows the same labels. Values come from the actual call sites that
 * emit CTA_CLICK (see grep for `targetAction:` across src/components,
 * src/app/api) — this list is not exhaustive by design: unknown/future
 * values degrade to a readable fallback rather than disappearing.
 */
const CTA_TARGET_ACTION_LABELS: Record<string, string> = {
  call: "Нажали на телефон",
  route: "Построили маршрут",
  website: "Перешли на сайт",
  instagram: "Открыли Instagram",
  buy: "Перешли к покупке билета",
  plan: "Открыли добавление в план",
  primary: "Нажали основную кнопку",
  external: "Перешли по внешней ссылке",
  book: "Нажали на запись",
  collection_lead_open: "Открыли заявку из подборки",
  collection_lead_resume: "Вернулись к заявке после входа",
  collection_lead_submit: "Нажали «Отправить» в заявке из подборки",
  collection_lead_created: "Заявка из подборки создана",
};

/** Raw `meta.targetAction` (or `null`/`undefined` when absent) -> Russian label. Never returns raw JSON. */
export function labelForCtaTargetAction(action: string | null | undefined): string {
  if (!action || !action.trim()) return "Без указания действия";
  const known = CTA_TARGET_ACTION_LABELS[action];
  if (known) return known;
  // Unknown/future action value: readable fallback, not a disappearing bucket.
  const humanized = action
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
  return `Действие «${humanized}»`;
}
