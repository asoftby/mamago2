/**
 * Экраны редактора события. Каждый собирает несколько разделов из
 * EVENT_WIZARD_STEPS; номер экрана — это то, что видит автор и `?step=` в адресе.
 * `extra` — необязательные разделы, они свёрнуты в «Дополнительно».
 */
export const EVENT_WIZARD_GROUPS = [
  { id: 1, title: "О событии", shortLabel: "О событии", stepIds: [1, 3, 4], extra: [9] },
  { id: 2, title: "Когда", shortLabel: "Когда", stepIds: [5], extra: [] },
  { id: 3, title: "Цена и запись", shortLabel: "Цена", stepIds: [6], extra: [] },
  { id: 4, title: "Место и организатор", shortLabel: "Место", stepIds: [2, 7, 8], extra: [] },
] as const;

/** Экраны разделов + «Проверка». */
export const TOTAL_EVENT_WIZARD_STEPS = EVENT_WIZARD_GROUPS.length + 1;

export function getEventGroup(groupId: number) {
  return EVENT_WIZARD_GROUPS.find((group) => group.id === groupId);
}

/** Все разделы экрана: сначала основные, потом «Дополнительно». */
export function eventGroupStepIds(groupId: number): number[] {
  const group = getEventGroup(groupId);
  return group ? [...group.stepIds, ...group.extra] : [];
}

export function eventGroupOfStep(stepId: number): number {
  return EVENT_WIZARD_GROUPS.find((group) => eventGroupStepIds(group.id).includes(stepId))?.id
    ?? TOTAL_EVENT_WIZARD_STEPS;
}
