import type { HeroGreetingModel } from "./get-hero-context";
import { getWeatherAdvice } from "./weather-scenario-layer";
import type { TimeOfDay } from "../model/types";

/**
 * Serializable data for the home «Погода» story (first ring in the Stories rail).
 * Built on the server from the already-fetched hero model: no extra weather call.
 */
export type WeatherStoryModel = {
  citySlug: string;
  cityName: string;
  /** City-local calendar day, used for the ring's seen state ("YYYY-MM-DD"). */
  dateKey: string;
  scenario: string;
  timeOfDay: TimeOfDay;
  maxTemperatureC: number | null;
  /** "+2°" — shown inside the ring and as the big number in the story. */
  temperatureLabel: string | null;
  /** "Облачно" — ring caption and story subtitle. */
  conditionLabel: string;
  /** "Сейчас +2°, облачно" */
  headline: string;
  feelsLikeLabel: string | null;
  rangeLabel: string | null;
  precipitationLabel: string | null;
  windLabel: string | null;
  advice: string | null;
};

export function formatSignedTemperature(value: number | null | undefined): string | null {
  if (value == null || Number.isNaN(value)) return null;
  const rounded = Math.round(value);
  // Avoid "-0°" and use a real minus sign for negatives.
  if (rounded === 0) return "0°";
  return rounded > 0 ? `+${rounded}°` : `−${Math.abs(rounded)}°`;
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function cityDateKey(now: Date, timeZone: string | undefined): string {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * Returns null when there is no real weather reading (provider failed / fallback model):
 * the story is only shown with actual data, never with invented weather.
 */
export function buildWeatherStoryModel(
  hero: HeroGreetingModel,
  options: { timeZone?: string; now?: Date } = {},
): WeatherStoryModel | null {
  const snapshot = hero.weatherSnapshot;
  if (!snapshot) return null;

  const temperatureLabel = formatSignedTemperature(snapshot.currentTemp);
  const condition = snapshot.currentCondition ?? snapshot.dailyCondition;
  if (!temperatureLabel && !condition) return null;

  const conditionLabel = condition ? capitalize(condition) : "Погода";
  const headline = temperatureLabel && condition
    ? `Сейчас ${temperatureLabel}, ${condition}`
    : temperatureLabel
      ? `Сейчас ${temperatureLabel}`
      : `Сейчас ${condition}`;

  const feels = formatSignedTemperature(snapshot.currentFeelsLike);
  const feelsLikeLabel = feels && feels !== temperatureLabel ? `Ощущается как ${feels}` : null;

  const min = formatSignedTemperature(snapshot.dailyMinTemp);
  const max = formatSignedTemperature(snapshot.dailyMaxTemp);
  const rangeLabel = min && max ? (min === max ? `Сегодня около ${max}` : `Сегодня от ${min} до ${max}`) : max ? `Сегодня до ${max}` : null;

  const precipitation = snapshot.precipitationProbability;
  const precipitationLabel = precipitation != null && !Number.isNaN(precipitation)
    ? `Вероятность осадков ${Math.round(precipitation)}%`
    : null;

  const wind = snapshot.windSpeed;
  const windLabel = wind != null && !Number.isNaN(wind) ? `Ветер ${Math.max(0, Math.round(wind))} м/с` : null;

  const advice = hero.weatherDayScenario
    ? capitalize(getWeatherAdvice({ scenario: hero.weatherDayScenario, timeOfDay: hero.timeOfDay, maxTemperatureC: hero.maxTemperatureC }))
    : null;

  return {
    citySlug: snapshot.citySlug,
    cityName: snapshot.cityName,
    dateKey: cityDateKey(options.now ?? new Date(), options.timeZone),
    scenario: hero.weatherScenario,
    timeOfDay: hero.timeOfDay,
    maxTemperatureC: hero.maxTemperatureC,
    temperatureLabel,
    conditionLabel,
    headline,
    feelsLikeLabel,
    rangeLabel,
    precipitationLabel,
    windLabel,
    advice: advice ? `${advice}.` : null,
  };
}
