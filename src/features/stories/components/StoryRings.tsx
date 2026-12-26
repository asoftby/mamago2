"use client";

import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from "react";
import { BoltIcon } from "@/components/icons/solar";
import { StoryRingItem } from "./StoryRingItem";
import { useStoryViewer } from "../hooks/useStoryViewer";
import { resolveStoryRingCoverUrl } from "../lib/resolveStoryRingCoverUrl";
import type { StoryCollection } from "../types/story";
import { unseenCount } from "../lib/seen";
import { ALL_STORIES_SEEN_TITLE, NEXT_STORY_LEAD, WEATHER_TRANSITION_SEEN, storyNextLabel, storySeenLabel } from "../lib/storyTransitionLabel";
import {
  WEATHER_STORY_FINISHED_EVENT,
  subscribeWeatherStory,
  hasWeatherStory,
} from "../lib/weatherStoryBridge";

/* The viewer opens on a click, so its code is not part of the first load. */
const StoryModal = lazy(() => import("./StoryModal").then((m) => ({ default: m.StoryModal })));

interface StoryRingsProps {
  stories: StoryCollection[];
}

export function StoryRings({ stories }: StoryRingsProps) {
  const {
    isOpen,
    orderedStories,
    sessionStories,
    newsComplete,
    continueAfterNews,
    activeStory,
    activeStoryIndex,
    activeItemIndex,
    seenIds,
    seenGroupStart,
    progressKey,
    paused,
    open,
    close,
    next,
    prev,
    pause,
    resume,
    markSeen,
  } = useStoryViewer(stories);

  // «Погода» is the first topic of the session: after it, show the same «Далее — …» card.
  const [afterWeather, setAfterWeather] = useState(false);
  useEffect(() => {
    const onFinished = () => setAfterWeather(true);
    window.addEventListener(WEATHER_STORY_FINISHED_EVENT, onFinished);
    return () => window.removeEventListener(WEATHER_STORY_FINISHED_EVENT, onFinished);
  }, []);
  const firstStoryTitle = storyNextLabel(orderedStories[0]);
  useEffect(() => {
    if (!afterWeather) return;
    const timeout = window.setTimeout(() => {
      setAfterWeather(false);
      if (orderedStories.length > 0) open(0);
    }, 1400);
    return () => window.clearTimeout(timeout);
  }, [afterWeather, orderedStories.length, open]);

  const weatherAvailable = useSyncExternalStore(subscribeWeatherStory, hasWeatherStory, () => false);

  const isFinalStory = activeStoryIndex === sessionStories.length - 1;
  const nextStory = activeStoryIndex !== null ? sessionStories[activeStoryIndex + 1] : null;

  useEffect(() => {
    if (!newsComplete || !nextStory) return;
    const timeout = window.setTimeout(continueAfterNews, 1400);
    return () => window.clearTimeout(timeout);
  }, [newsComplete, nextStory, continueAfterNews]);

  return (
    <>
      {orderedStories.map((story, index) => {
        const newCount = unseenCount(story.items, seenIds);
        return <StoryRingItem
          key={story.id}
          title={story.title}
          seen={newCount === 0}
          unseenCount={newCount}
          coverImageUrl={resolveStoryRingCoverUrl(story, seenIds)}
          fallbackContent={
            story.intent === "breaking_news" ? (
              <div
                className="flex h-full w-full items-center justify-center rounded-full bg-[#FFF6F1]"
                aria-hidden
              >
                <BoltIcon className="h-[30px] w-[30px] text-[#EF8759]" />
              </div>
            ) : undefined
          }
          onClick={() => open(index)}
        />
      })}

      {afterWeather && (
        <div role="dialog" aria-modal="true" aria-label="Следующая тема" className="fixed inset-0 z-[110] flex flex-col items-center justify-center bg-black/85 px-6 text-center text-white">
          <div className="space-y-3" aria-live="polite">
            <p className="text-sm text-white/60">Вы просмотрели {WEATHER_TRANSITION_SEEN}</p>
            {firstStoryTitle ? (
              <div className="space-y-1">
                <p className="text-base font-normal text-white">{NEXT_STORY_LEAD}</p>
                <h2 className="text-2xl font-semibold tracking-[-0.015em]">{firstStoryTitle}</h2>
              </div>
            ) : null}
          </div>
        </div>
      )}
      {isOpen && newsComplete && activeStory && (
        <div role="dialog" aria-modal="true" aria-label={isFinalStory ? "Все истории просмотрены" : "Следующая тема"} className="fixed inset-0 z-[110] flex flex-col items-center justify-center bg-black/85 px-6 text-center text-white">
          {isFinalStory ? (
            <>
              <h2 className="text-2xl font-semibold tracking-[-0.015em]">{ALL_STORIES_SEEN_TITLE}</h2>
              <button type="button" onClick={close} className="absolute bottom-[max(32px,env(safe-area-inset-bottom))] left-6 right-6 mx-auto min-h-12 max-w-sm rounded-full bg-white px-5 font-semibold text-[#141210]">Закрыть</button>
            </>
          ) : (
            <div className="space-y-3" aria-live="polite">
              <p className="text-sm text-white/60">Вы просмотрели {storySeenLabel(activeStory)}</p>
              <div className="space-y-1">
                <p className="text-base font-normal text-white">{NEXT_STORY_LEAD}</p>
                <h2 className="text-2xl font-semibold tracking-[-0.015em]">{storyNextLabel(nextStory)}</h2>
              </div>
            </div>
          )}
        </div>
      )}
      {isOpen && !newsComplete && activeStory && activeStoryIndex !== null && (
        <Suspense fallback={<div className="fixed inset-0 z-[100] bg-black/70" aria-hidden />}>
        <StoryModal
          activeStory={activeStory}
          activeStoryIndex={activeStoryIndex}
          activeItemIndex={activeItemIndex}
          totalStories={sessionStories.length}
          progressKey={progressKey}
          paused={paused}
          seenOfferIds={seenIds}
          seenGroupStart={seenGroupStart}
          onNext={next}
          hasPreviousTopic={activeStoryIndex > 0 || weatherAvailable}
          onPrev={prev}
          onClose={close}
          onPause={pause}
          onResume={resume}
          onItemShown={markSeen}
        />
        </Suspense>
      )}
    </>
  );
}
