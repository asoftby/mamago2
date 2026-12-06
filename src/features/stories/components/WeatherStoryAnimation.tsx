import { resolveHomeWeatherScenario } from "@/features/hero-weather/lib/weather-scenario-layer";
import type { TimeOfDay } from "@/features/hero-weather/model/types";

type Kind = "snow" | "rain" | "storm" | "wind" | "clouds" | "sun" | "stars";

function resolveKind(scenario: string, timeOfDay: TimeOfDay, maxTemperatureC: number | null): Kind {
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

/** Deterministic pseudo-random in [0,1) so server and client markup match. */
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function Particles({ count, kind }: { count: number; kind: "snow" | "rain" | "star" | "wind" }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`wsa-p wsa-${kind}`}
          style={{
            left: `${rnd(i, 1) * 100}%`,
            top: kind === "star" || kind === "wind" ? `${rnd(i, 4) * 100}%` : undefined,
            animationDelay: `${-rnd(i, 2) * 8}s`,
            animationDuration: `${kind === "snow" ? 6 + rnd(i, 3) * 6 : kind === "rain" ? 0.7 + rnd(i, 3) * 0.5 : kind === "wind" ? 2 + rnd(i, 3) * 2 : 2 + rnd(i, 3) * 3}s`,
            opacity: 0.35 + rnd(i, 5) * 0.55,
            ["--s" as string]: 0.6 + rnd(i, 6) * 0.9,
          }}
        />
      ))}
    </>
  );
}

/**
 * Decorative weather layer for the «Погода» story hero (iPhone Weather style).
 * Pure CSS: no requests, no JS timers; disabled via prefers-reduced-motion.
 */
export function WeatherStoryAnimation({
  scenario,
  timeOfDay,
  maxTemperatureC,
}: {
  scenario: string;
  timeOfDay: TimeOfDay;
  maxTemperatureC: number | null;
}) {
  const kind = resolveKind(scenario, timeOfDay, maxTemperatureC);
  return (
    <div className="wsa pointer-events-none absolute inset-0 z-[1] overflow-hidden" aria-hidden data-kind={kind}>
      {kind !== "snow" && kind !== "stars" && <div className="wsa-sky" />}
      {kind === "snow" && <Particles count={48} kind="snow" />}
      {(kind === "rain" || kind === "storm") && <Particles count={44} kind="rain" />}
      {kind === "storm" && <div className="wsa-flash" />}
      {kind === "wind" && <Particles count={26} kind="wind" />}
      {kind === "stars" && <Particles count={26} kind="star" />}
      {kind === "sun" && (
        <>
          <div className="wsa-rays" />
          <div className="wsa-sun" />
          <div className="wsa-flare wsa-flare-a" />
          <div className="wsa-flare wsa-flare-b" />
          <div className="wsa-cloud wsa-cloud-a" />
          <div className="wsa-cloud-c" />
        </>
      )}
      {kind === "clouds" && (
        <>
          <div className="wsa-puff wsa-puff-3" />
          <div className="wsa-puff wsa-puff-1" />
          <div className="wsa-puff wsa-puff-2" />
          <div className="wsa-puff wsa-puff-4" />
          <div className="wsa-puff wsa-puff-5" />
        </>
      )}
      {(kind === "clouds" || kind === "rain" || kind === "storm" || kind === "snow" || kind === "wind") && (
        <>
          <div className="wsa-cloud wsa-cloud-a" />
          <div className="wsa-cloud wsa-cloud-b" />
        </>
      )}
    </div>
  );
}
