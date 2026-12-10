/**
 * Tiny client-side bridge between the «Погода» ring (rendered via the server `leading` slot)
 * and the regular story viewer, so weather behaves as the first topic of one viewing session.
 */
export const WEATHER_STORY_FINISHED_EVENT = "mamago:weather-story-finished";
export const WEATHER_STORY_REOPEN_EVENT = "mamago:weather-story-reopen";

let weatherRegistrations = 0;
const listeners = new Set<() => void>();

export function subscribeWeatherStory(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notifyWeatherAvailability() {
  listeners.forEach((listener) => listener());
}

export function registerWeatherStory(): () => void {
  weatherRegistrations += 1;
  notifyWeatherAvailability();
  return () => {
    weatherRegistrations = Math.max(0, weatherRegistrations - 1);
    notifyWeatherAvailability();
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
