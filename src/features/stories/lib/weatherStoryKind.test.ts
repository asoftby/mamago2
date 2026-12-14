import assert from "node:assert/strict";
import { WEATHER_STATE_SHORT_LABEL, resolveWeatherStoryKind, weatherRingCaption } from "./weatherStoryKind";

// Every visual state has a short caption that fits under the ring.
for (const [kind, label] of Object.entries(WEATHER_STATE_SHORT_LABEL)) {
  assert.ok(label.length > 0 && label.length <= 9, `${kind}: ${label}`);
}
assert.equal(new Set(Object.values(WEATHER_STATE_SHORT_LABEL)).size, Object.keys(WEATHER_STATE_SHORT_LABEL).length);

// Short provider conditions are kept; long ones and the placeholder fall back to the state.
assert.equal(weatherRingCaption("clouds", "Пасмурно"), "Пасмурно");
assert.equal(weatherRingCaption("clouds", "Туман"), "Туман");
assert.equal(weatherRingCaption("snow", "Небольшой снег с дождём"), "Снег");
assert.equal(weatherRingCaption("rain", "Погода"), "Дождь");
assert.equal(weatherRingCaption("sun", null), "Солнечно");
assert.equal(weatherRingCaption("stars", "  "), "Ясно");

// The same state mapping as the story animation.
assert.equal(resolveWeatherStoryKind("great_outdoor", "day", 18), "sun");
assert.equal(resolveWeatherStoryKind("good_outdoor", "night", 18), "stars");
assert.equal(resolveWeatherStoryKind("snow_indoor", "day", -3), "snow");
assert.equal(resolveWeatherStoryKind("heavy_rain_indoor", "day", 12), "rain");
assert.equal(resolveWeatherStoryKind("storm_alert", "day", 20), "storm");
assert.equal(resolveWeatherStoryKind("windy_caution", "day", 8), "wind");
assert.equal(resolveWeatherStoryKind("cold_mixed", "day", -1), "clouds");

console.log("weather story kind tests: OK");
