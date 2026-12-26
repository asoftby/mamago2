import { HeroMoodIcon } from "@/features/hero-weather/ui/HeroMoodIcon";
import type { WeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { cn } from "@/lib/utils";
import { WeatherStoryAnimation } from "./WeatherStoryAnimation";

/**
 * Inside of a weather circle: a mini sky with motion, the temperature and, when `iconSize` is set, the condition icon.
 * Shared by the home stories ring and the header; still under prefers-reduced-motion.
 */
export function WeatherRingFace({
  model,
  iconSize,
  iconClassName,
  temperatureClassName,
  paused,
}: {
  model: WeatherStoryModel;
  iconSize?: number;
  iconClassName?: string;
  temperatureClassName: string;
  paused?: boolean;
}) {
  return (
    <>
      <WeatherStoryAnimation
        scenario={model.scenario}
        timeOfDay={model.timeOfDay}
        maxTemperatureC={model.maxTemperatureC}
        mini
        paused={paused}
      />
      <span className="pointer-events-none absolute inset-0 z-[1] bg-[rgba(12,20,32,0.22)]" />
      {iconSize ? (
        <HeroMoodIcon
          scenario={model.scenario}
          timeOfDay={model.timeOfDay}
          maxTemperatureC={model.maxTemperatureC}
          size={iconSize}
          className={cn("relative z-[2]", iconClassName)}
        />
      ) : null}
      {model.temperatureLabel ? (
        <span className={cn("relative z-[2] font-bold leading-none [text-shadow:0_1px_4px_rgba(0,0,0,0.35)]", temperatureClassName)}>
          {model.temperatureLabel}
        </span>
      ) : null}
    </>
  );
}
