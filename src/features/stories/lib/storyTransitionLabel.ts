/**
 * Copy of the «Вы просмотрели … / Дальше покажем …» card between story rings.
 * One entry per story intent, matching what the ring really contains
 * (see src/lib/stories/registry.ts): «Сегодня» = today's events (serial
 * «running» programs are folded into it), «Бесплатно» = free events and
 * offers for the next 7 days.
 */
interface TransitionCopy {
  /** Accusative, lower case: «Вы просмотрели {seen}». */
  seen: string;
  /** Headline after «Дальше покажем». */
  next: string;
}

export const WEATHER_TRANSITION_SEEN = "погоду";
export const ALL_STORIES_SEEN_TITLE = "Вы просмотрели все истории";
export const NEXT_STORY_LEAD = "Дальше покажем";

const TRANSITION_COPY: Partial<Record<string, TransitionCopy>> = {
  today: { seen: "события на сегодня", next: "События на сегодня" },
  running: { seen: "события на сегодня", next: "События на сегодня" },
  free: { seen: "бесплатные события", next: "Бесплатные события на неделю" },
  lastchance: { seen: "события, которые скоро закончатся", next: "Что скоро закончится" },
  breaking_news: { seen: "новости", next: "Новости" },
};

type StoryLike = { intent: string; title: string } | null | undefined;

/** «Вы просмотрели …» object; falls back to the ring title. */
export function storySeenLabel(story: StoryLike): string | undefined {
  if (!story) return undefined;
  return TRANSITION_COPY[story.intent]?.seen ?? story.title.toLowerCase();
}

/** Headline of the next topic; falls back to the ring title. */
export function storyNextLabel(story: StoryLike): string | undefined {
  if (!story) return undefined;
  return TRANSITION_COPY[story.intent]?.next ?? story.title;
}
