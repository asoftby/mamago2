import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { WeatherStoryAnimation, particleStyle } from "./WeatherStoryAnimation";

// Particle styles: fixed-precision strings, no undefined keys, stable across calls.
for (const kind of ["snow", "rain", "star", "wind"] as const) {
  for (let i = 0; i < 48; i += 1) {
    const a = particleStyle(i, kind, 0.5);
    assert.deepEqual(a, particleStyle(i, kind, 0.5));
    for (const [key, value] of Object.entries(a)) {
      assert.equal(typeof value, "string", `${kind}#${i}.${key}`);
      assert.ok(!/\d\.\d{3,}/.test(value), `${kind}#${i}.${key}=${value} has more than 2 decimals`);
    }
    assert.equal("top" in a, kind === "star" || kind === "wind");
  }
}
// Particles are not all the same.
assert.notEqual(particleStyle(0, "snow").left, particleStyle(1, "snow").left);

// Two server renders (full story and mini ring) are byte-identical.
const scenarios = [["snow_indoor", "day"], ["heavy_rain_indoor", "day"], ["storm_alert", "day"], ["windy_caution", "day"], ["good_outdoor", "night"], ["good_outdoor", "day"]] as const;
for (const [scenario, timeOfDay] of scenarios) {
  for (const mini of [false, true]) {
    const el = () => createElement(WeatherStoryAnimation, { scenario, timeOfDay, maxTemperatureC: 10, mini });
    const html = renderToString(el());
    assert.equal(html, renderToString(el()));
    assert.ok(!/\d\.\d{3,}/.test(html), `${scenario} mini=${mini}: long float in markup`);
  }
}
console.log("weather story animation tests: OK");
