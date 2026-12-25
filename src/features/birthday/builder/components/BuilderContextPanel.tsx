"use client";

import type { BirthdayBuilderState } from "../types/builder";

const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const GUESTS_LABELS: Record<string, string> = { up5: "до 5 детей", "5-10": "6–10 детей", "10-15": "11–15 детей", "15plus": "16 и больше детей" };
const PLACE_LABELS: Record<string, string> = { HOME: "Дома", OUTDOOR: "На природе", VENUE: "На площадке", PACKAGE: "Готовый пакет" };
const BUDGET_LABELS: Record<string, string> = { up300: "до 300 BYN", "300-600": "300–600 BYN", "600-1000": "600–1000 BYN", "1000plus": "от 1000 BYN" };

function day(key: string | null): string | null {
  if (!key) return null;
  const [, month, date] = key.split("-").map(Number);
  return `${date} ${MONTHS_SHORT[month] ?? ""}`;
}

/** What the parent has chosen so far, in one place on wide screens. Rows appear as they are chosen. */
export function BuilderContextPanel({ state, baseTitle }: { state: BirthdayBuilderState; baseTitle: string | null }) {
  const { quiz } = state;
  const rows: Array<[string, string]> = [];
  if (baseTitle) rows.push(["Основа", baseTitle]);
  const from = day(quiz.dateRangeFrom);
  const to = day(quiz.dateRangeTo);
  if (from) rows.push(["Дата", to && to !== from ? `${from} — ${to}` : from]);
  if (quiz.partyForChild?.name) {
    rows.push(["Именинник", quiz.partyForChild.name + (quiz.partyForChild.ageLabel ? ", " + quiz.partyForChild.ageLabel : "")]);
  }
  if (quiz.guestsGroup) rows.push(["Гости", GUESTS_LABELS[quiz.guestsGroup] ?? quiz.guestsGroup]);
  if (quiz.placeType) rows.push(["Формат", PLACE_LABELS[quiz.placeType] ?? quiz.placeType]);
  if (quiz.budgetGroup && BUDGET_LABELS[quiz.budgetGroup]) rows.push(["Бюджет", BUDGET_LABELS[quiz.budgetGroup]]);

  return (
    <aside aria-label="Ваш выбор" className="pb-context-panel">
      <p className="pb-context-title">Ваш праздник</p>
      {rows.length === 0 ? (
        <p className="pb-context-empty">Здесь появится всё, что вы выберете.</p>
      ) : (
        <dl className="pb-context-list">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
