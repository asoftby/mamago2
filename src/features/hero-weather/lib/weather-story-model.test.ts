import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasWeatherStory, registerWeatherStory, subscribeWeatherStory } from "../../stories/lib/weatherStoryBridge";

import { getFallbackHeroModel, type HeroGreetingModel } from "./get-hero-context";
import { buildWeatherStoryModel, formatSignedTemperature } from "./weather-story-model";
import { getWeatherAdvice } from "./weather-scenario-layer";

// --- formatting ---
assert.equal(formatSignedTemperature(2.4), "+2°");
assert.equal(formatSignedTemperature(-0.4), "0°");
assert.equal(formatSignedTemperature(-3.6), "−4°");
assert.equal(formatSignedTemperature(null), null);

// --- no real weather → no story (never invent weather) ---
assert.equal(buildWeatherStoryModel(getFallbackHeroModel({ cityName: "Минск", citySlug: "minsk" })), null);

const base = getFallbackHeroModel({ cityName: "Минск", citySlug: "minsk" });
const hero: HeroGreetingModel = {
  ...base,
  weatherScenario: "cold_mixed",
  weatherDayScenario: "cold_indoor",
  timeOfDay: "day",
  maxTemperatureC: 2,
  weatherSnapshot: {
    citySlug: "minsk",
    cityName: "Минск",
    provider: "open-meteo",
    currentTemp: 1.6,
    currentFeelsLike: -1.2,
    currentCondition: "облачно",
    dailyMinTemp: 0.8,
    dailyMaxTemp: 2.2,
    dailyCondition: "облачно",
    precipitationProbability: 30,
    windSpeed: 4.4,
    outdoorScore: "BAD_FOR_OUTDOOR",
    updatedAt: "2026-12-04T09:00:00.000Z",
  },
};

const model = buildWeatherStoryModel(hero, { timeZone: "Europe/Minsk", now: new Date("2026-12-04T22:30:00Z") });
assert.ok(model);
assert.equal(model.temperatureLabel, "+2°");
assert.equal(model.conditionLabel, "Облачно");
assert.equal(model.headline, "Сейчас +2°, облачно");
assert.equal(model.feelsLikeLabel, "Ощущается как −1°");
assert.equal(model.rangeLabel, "Сегодня от +1° до +2°");
assert.equal(model.precipitationLabel, "Вероятность осадков 30%");
assert.equal(model.windLabel, "Ветер 4 м/с");
// City-local day (Minsk is UTC+3): 22:30Z is already Dec 5 there.
assert.equal(model.dateKey, "2026-12-05");
assert.ok(model.advice && /^[А-ЯЁ]/.test(model.advice) && model.advice.endsWith("."));

// Same feels-like as actual temperature → no redundant line.
const same = buildWeatherStoryModel({ ...hero, weatherSnapshot: { ...hero.weatherSnapshot!, currentFeelsLike: 2.1 } });
assert.equal(same?.feelsLikeLabel, null);

// Parent-facing advice copy contains no English UI jargon.
for (const scenario of ["sunny_outdoor", "rain_indoor", "windy_caution", "cold_indoor", "hot_mixed", "cloudy_mixed", "snow_indoor", "storm_caution"] as const) {
  for (const timeOfDay of ["morning", "day", "evening", "night"] as const) {
    for (const t of [0, 1, 2, 3]) {
      const advice = getWeatherAdvice({ scenario, timeOfDay, maxTemperatureC: t });
      assert.ok(!/[a-z]/i.test(advice), `advice must be Russian: ${scenario}/${timeOfDay}: ${advice}`);
    }
  }
}

console.log("weather-story-model test: OK");


// Weather availability changes reactively when the streamed ring mounts or unmounts.
const availability: boolean[] = [];
const unsubscribe = subscribeWeatherStory(() => availability.push(hasWeatherStory()));
const unregister = registerWeatherStory();
assert.equal(hasWeatherStory(), true);
unregister();
assert.equal(hasWeatherStory(), false);
unsubscribe();
assert.deepEqual(availability, [true, false]);
// Source contract: desktop arrows, mobile taps and keyboard all use the same prev handler.
const rings = readFileSync(new URL("../../stories/components/StoryRings.tsx", import.meta.url), "utf8");
const modal = readFileSync(new URL("../../stories/components/StoryModal.tsx", import.meta.url), "utf8");
const visual = readFileSync(new URL("../../stories/components/StoryModalVisual.tsx", import.meta.url), "utf8");
const viewer = readFileSync(new URL("../../stories/hooks/useStoryViewer.ts", import.meta.url), "utf8");
assert.match(rings, /hasPreviousTopic=\{activeStoryIndex > 0 \|\| weatherAvailable\}/);
assert.match(rings, /onPrev=\{prev\}/);
assert.match(modal, /hasPreviousTopic=\{hasPreviousTopic\}/);
assert.match(visual, /const isFirst = !hasPreviousTopic && !prevItem && activeItemIndex === 0/);
assert.match(viewer, /activeStoryIndex === 0 && activeItemIndex === 0 && hasWeatherStory\(\)[\s\S]*?emitWeatherStoryReopen\(\)/);
assert.match(viewer, /if \(e.key === "ArrowLeft"\) prev\(\)/);
