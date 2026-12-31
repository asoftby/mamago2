/** Одна подсказка в статистике публикации. Пороги только здесь. */
const MIN_DAYS = 7;
const FEW_IMPRESSIONS = 300;
const LOW_OPEN_RATE = 0.05;
const MIN_OPENS = 50;
const LOW_CONTACT_RATE = 0.01;

export type StatisticsHint = { text: string; action: "boost" | "edit" };

export function statisticsHint(input: {
  days: number; impressions: number; opens: number; contacts: number;
  /** false, если продвигать нельзя или оно уже идёт. */
  canBoost: boolean;
}): StatisticsHint | null {
  const { days, impressions, opens, contacts, canBoost } = input;
  // Короткий период и публикация без показов (не опубликована) — выводы были бы случайными.
  if (days < MIN_DAYS || impressions === 0) return null;
  if (impressions < FEW_IMPRESSIONS) {
    return canBoost ? { action: "boost", text: "Публикацию пока мало кто видит. Продвижение добавит показов." } : null;
  }
  if (opens / impressions < LOW_OPEN_RATE) return { action: "edit", text: "Видят, но редко открывают. Попробуйте другое фото или название." };
  if (opens >= MIN_OPENS && contacts / opens < LOW_CONTACT_RATE) {
    return { action: "edit", text: "Открывают, но не нажимают. Проверьте цену, даты и описание." };
  }
  return null;
}
