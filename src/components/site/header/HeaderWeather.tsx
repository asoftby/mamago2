"use client";

import { useEffect, useState } from "react";
import { Portal } from "@/components/ui/portal";
import type { WeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { WeatherRingFace } from "@/features/stories/components/WeatherRingFace";
import { WeatherStoryModal } from "@/features/stories/components/WeatherStoryModal";

type Cached = { at: number; model: Promise<WeatherStoryModel | null> };
const cache = new Map<string, Cached>();

/** The desktop and mobile headers are both mounted, so they share one request per city. */
function loadWeather(citySlug: string): Promise<WeatherStoryModel | null> {
  const hit = cache.get(citySlug);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.model;
  const model = fetch(`/api/weather/today?city=${encodeURIComponent(citySlug)}`)
    .then((response) => (response.ok ? response.json() : null))
    .then((json) => (json?.model ?? null) as WeatherStoryModel | null)
    .catch(() => null);
  cache.set(citySlug, { at: Date.now(), model });
  void model.then((value) => { if (!value) cache.delete(citySlug); });
  return model;
}

/** Today's weather circle next to the city; opens the detailed weather card. Hidden without real data. */
export function HeaderWeather({ citySlug }: { citySlug: string }) {
  /** `undefined` while loading, so the header keeps the place and does not jump. */
  const [model, setModel] = useState<WeatherStoryModel | null | undefined>(undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadWeather(citySlug).then((value) => {
      if (!cancelled) setModel(value);
    });
    return () => {
      cancelled = true;
    };
  }, [citySlug]);

  if (model === null) return null;
  if (!model) return <span className="h-11 w-11 shrink-0 rounded-full bg-[#F6F1E9]" aria-hidden />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Погода: ${model.headline}`}
        title={model.headline}
        className="relative flex h-11 w-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-full bg-gradient-to-b from-[#2F4A63] to-[#16273A] text-white outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-2"
      >
        <WeatherRingFace model={model} temperatureClassName="text-[16px]" />
      </button>
      {open ? (
        <Portal>
          <WeatherStoryModal model={model} story={false} onClose={() => setOpen(false)} />
        </Portal>
      ) : null}
    </>
  );
}
