/**
 * Tiny client-side bridge between the «Погода» ring (rendered via the server `leading` slot)
 * and the regular story viewer, so weather behaves as the first topic of one viewing session.
 */
export const WEATHER_STORY_FINISHED_EVENT = "mamago:weather-story-finished";
export const WEATHER_STORY_REOPEN_EVENT = "mamago:weather-story-reopen";

let weatherRegistrations = 0;

export function registerWeatherStory(): () => void {
  weatherRegistrations += 1;
  return () => {
    weatherRegistrations = Math.max(0, weatherRegistrations - 1);
  };
}

export function hasWeatherStory(): boolean {
  return weatherRegistrations > 0;
}

export function emitWeatherStoryFinished() {
  window.dispatchEvent(new Event(WEATHER_STORY_FINISHED_EVENT));
}

export function emitWeatherStoryReopen() {
  window.dispatchEvent(new Event(WEATHER_STORY_REOPEN_EVENT));
}
