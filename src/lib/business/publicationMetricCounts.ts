export const PUBLICATION_METRIC_EVENT_TYPES = ["CARD_VIEW", "DETAIL_OPEN", "SAVE", "PLAN_ADD", "CTA_CLICK"] as const;
/** «В план» и «в идеи» — не обращение к бизнесу: они уже посчитаны в «Добавили в план» и «Сохранения». */
export const NON_CONTACT_CTA_ACTIONS = ["plan", "ideas"];
export function isContactCtaAction(action: string | null | undefined) {
  return !NON_CONTACT_CTA_ACTIONS.includes(action?.trim().toLowerCase() ?? "");
}
export type PublicationMetricCounts = { impressions: number; opens: number; saves: number; planAdds: number; ctaClicks: number };
export function emptyPublicationMetricCounts(): PublicationMetricCounts {
  return { impressions: 0, opens: 0, saves: 0, planAdds: 0, ctaClicks: 0 };
}
export function addPublicationMetricCount(metrics: PublicationMetricCounts, eventType: string, count: number) {
  switch (eventType) {
    case "CARD_VIEW": metrics.impressions += count; break;
    case "DETAIL_OPEN": metrics.opens += count; break;
    case "SAVE": metrics.saves += count; break;
    case "PLAN_ADD": metrics.planAdds += count; break;
    case "CTA_CLICK": metrics.ctaClicks += count; break;
  }
}
export function publicationRates(m: PublicationMetricCounts) {
  const rate = (n: number, d: number) => d > 0 ? n / d : null;
  return { openRate: rate(m.opens, m.impressions), saveRate: rate(m.saves, m.opens), planRate: rate(m.planAdds, m.saves), ctaRateVsOpens: rate(m.ctaClicks, m.opens) };
}
