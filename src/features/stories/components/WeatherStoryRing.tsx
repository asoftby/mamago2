"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HeroMoodIcon } from "@/features/hero-weather/ui/HeroMoodIcon";
import type { WeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { StoryRingItem } from "./StoryRingItem";
import { WeatherStoryModal } from "./WeatherStoryModal";
import { WeatherStoryAnimation } from "./WeatherStoryAnimation";
import { resolveWeatherStoryKind, weatherRingCaption } from "../lib/weatherStoryKind";
import {
  WEATHER_STORY_REOPEN_EVENT,
  emitWeatherStoryFinished,
  registerWeatherStory,
} from "../lib/weatherStoryBridge";

export const WEATHER_STORY_SEEN_STORAGE_KEY = "mamago.weatherStory.seenDate";

function readSeenDate(): string | null {
  try {
    return window.localStorage.getItem(WEATHER_STORY_SEEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

const SEEN_CHANGE_EVENT = "mamago:weather-story-seen";

function writeSeenDate(dateKey: string) {
  try {
    window.localStorage.setItem(WEATHER_STORY_SEEN_STORAGE_KEY, dateKey);
  } catch {
    // private mode / quota — the ring just stays highlighted
  }
  window.dispatchEvent(new Event(SEEN_CHANGE_EVENT));
}

function subscribeSeen(onChange: () => void) {
  window.addEventListener(SEEN_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SEEN_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** First ring of the home Stories rail: today's weather. Highlighted until opened once per city-local day. */
export function WeatherStoryRing({ model }: { model: WeatherStoryModel | null }) {
  const [open, setOpen] = useState(false);
  // Server and first client render: not seen (highlighted), then the stored day decides.
  const seenDate = useSyncExternalStore(subscribeSeen, readSeenDate, () => null);
  const seen = model != null && seenDate === model.dateKey;

  const handleOpen = useCallback(() => {
    if (!model) return;
    writeSeenDate(model.dateKey);
    setOpen(true);
  }, [model]);

  const handleClose = useCallback(() => setOpen(false), []);
  const handleComplete = useCallback(() => {
    setOpen(false);
    emitWeatherStoryFinished();
  }, []);

  const hasModel = model != null;
  // Ring motion runs only while the ring is on screen.
  const ringRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ringRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasModel]);
  useEffect(() => {
    if (!hasModel) return;
    const unregister = registerWeatherStory();
    const reopen = () => setOpen(true);
    window.addEventListener(WEATHER_STORY_REOPEN_EVENT, reopen);
    return () => {
      unregister();
      window.removeEventListener(WEATHER_STORY_REOPEN_EVENT, reopen);
    };
  }, [hasModel]);

  if (!model) return null;

  const kind = resolveWeatherStoryKind(model.scenario, model.timeOfDay, model.maxTemperatureC);
  const caption = weatherRingCaption(kind, model.conditionLabel);

  return (
    <>
      <StoryRingItem
        title={caption}
        ariaLabel={`Открыть: Погода, ${caption.toLowerCase()}`}
        seen={seen}
        onClick={handleOpen}
        coverImageUrl={null}
        fallbackContent={
          // Mini version of the story background: same sky and motion, fewer
          // CSS-only particles; still under prefers-reduced-motion.
          <div ref={ringRef} className="relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#2F4A63] to-[#16273A] text-white" aria-hidden>
            <WeatherStoryAnimation
              scenario={model.scenario}
              timeOfDay={model.timeOfDay}
              maxTemperatureC={model.maxTemperatureC}
              mini
              paused={!visible}
            />
            <div className="pointer-events-none absolute inset-0 z-[1] bg-[rgba(12,20,32,0.22)]" />
            <HeroMoodIcon
              scenario={model.scenario}
              timeOfDay={model.timeOfDay}
              maxTemperatureC={model.maxTemperatureC}
              size={34}
              className="relative z-[2] md:scale-110"
            />
            {model.temperatureLabel ? (
              <span className="relative z-[2] text-[15px] font-bold leading-none [text-shadow:0_1px_4px_rgba(0,0,0,0.35)] md:text-[17px]">{model.temperatureLabel}</span>
            ) : null}
          </div>
        }
      />
      {open ? <WeatherStoryModal model={model} onClose={handleClose} onComplete={handleComplete} /> : null}
    </>
  );
}

/** Same footprint as a ring while the weather streams in, so the rail does not jump. */
export function WeatherStoryRingSkeleton() {
  return (
    <div className="flex shrink-0 flex-col items-center gap-2" aria-hidden>
      <div className="h-[87px] w-[87px] animate-pulse rounded-full bg-neutral-200 md:h-[104px] md:w-[104px]" />
      <div className="h-3 w-12 animate-pulse rounded bg-neutral-200" />
    </div>
  );
}
