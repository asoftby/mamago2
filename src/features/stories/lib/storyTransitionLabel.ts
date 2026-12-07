/**
 * Topic name on the «Вы просмотрели … / Далее — …» transition card.
 * The ring keeps its short title («Сегодня»); the card spells out what the topic is.
 */
const TRANSITION_LABELS: Partial<Record<string, string>> = {
  today: "События на сегодня",
};

export function storyTransitionLabel(story: { intent: string; title: string } | null | undefined): string | undefined {
  if (!story) return undefined;
  return TRANSITION_LABELS[story.intent] ?? story.title;
}
