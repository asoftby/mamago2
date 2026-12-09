import { resolveHomeWeatherScenario } from "@/features/hero-weather/lib/weather-scenario-layer";
import type { TimeOfDay } from "@/features/hero-weather/model/types";

/** Visual weather state shared by the story animation and the home ring. */
export type WeatherStoryKind = "snow" | "rain" | "storm" | "wind" | "clouds" | "sun" | "stars";

export function resolveWeatherStoryKind(
  scenario: string,
  timeOfDay: TimeOfDay,
  maxTemperatureC: number | null,
): WeatherStoryKind {
  const home = resolveHomeWeatherScenario({
    scenario: scenario as Parameters<typeof resolveHomeWeatherScenario>[0]["scenario"],
    maxTemperatureC,
  });
  switch (home) {
    case "snow_indoor":
      return "snow";
    case "rain_indoor":
      return "rain";
    case "storm_caution":
      return "storm";
    case "windy_caution":
      return "wind";
    case "sunny_outdoor":
    case "hot_mixed":
      return timeOfDay === "night" ? "stars" : "sun";
    default:
      return "clouds";
  }
}

/** One short name per state, for the ring caption (max ~9 chars to fit 87px). */
export const WEATHER_STATE_SHORT_LABEL: Record<WeatherStoryKind, string> = {
  snow: "Снег",
  rain: "Дождь",
  storm: "Гроза",
  wind: "Ветрено",
  clouds: "Облачно",
  sun: "Солнечно",
  stars: "Ясно",
};

/** Longest provider condition still readable under the ring without truncation. */
const MAX_RING_CONDITION_LENGTH = 9;

/**
 * Ring caption: the provider's own condition when it is short («Пасмурно»,
 * «Туман»), otherwise the state's short name, so the caption never truncates.
 */
export function weatherRingCaption(kind: WeatherStoryKind, conditionLabel: string | null | undefined): string {
  const condition = conditionLabel?.trim();
  if (condition && condition !== "Погода" && condition.length <= MAX_RING_CONDITION_LENGTH) return condition;
  return WEATHER_STATE_SHORT_LABEL[kind];
}
