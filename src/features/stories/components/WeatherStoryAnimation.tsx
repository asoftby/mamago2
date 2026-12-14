import type { TimeOfDay } from "@/features/hero-weather/model/types";
import { resolveWeatherStoryKind as resolveKind } from "../lib/weatherStoryKind";

type ParticleKind = "snow" | "rain" | "star" | "wind";

/** Deterministic pseudo-random in [0,1): same value on server and client. */
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Short fixed-precision string: the browser keeps it verbatim, so hydration matches. */
const fx = (value: number) => String(Math.round(value * 100) / 100);

/**
 * Inline style of one particle. Every value is a pre-rounded string and absent
 * keys are omitted (never `undefined`), so server HTML and client render are
 * byte-identical (raw floats got re-serialized by CSSOM → hydration mismatch).
 */
export function particleStyle(i: number, kind: ParticleKind, size = 1): Record<string, string> {
  const duration =
    kind === "snow" ? 6 + rnd(i, 3) * 6 : kind === "rain" ? 0.7 + rnd(i, 3) * 0.5 : 2 + rnd(i, 3) * (kind === "wind" ? 2 : 3);
  const style: Record<string, string> = {
    left: `${fx(rnd(i, 1) * 100)}%`,
    animationDelay: `${fx(-rnd(i, 2) * 8)}s`,
    animationDuration: `${fx(duration)}s`,
    opacity: fx(0.35 + rnd(i, 5) * 0.55),
    "--s": fx((0.6 + rnd(i, 6) * 0.9) * size),
  };
  if (kind === "star" || kind === "wind") style.top = `${fx(rnd(i, 4) * 100)}%`;
  return style;
}

function Particles({ count, kind, size = 1 }: { count: number; kind: ParticleKind; size?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`wsa-p wsa-${kind}`} style={particleStyle(i, kind, size)} />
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
  mini = false,
  paused = false,
}: {
  scenario: string;
  timeOfDay: TimeOfDay;
  maxTemperatureC: number | null;
  /** Small surfaces (home ring): a quarter of the particles, half-size flakes. */
  mini?: boolean;
  /** Freeze all motion (e.g. ring scrolled out of view). */
  paused?: boolean;
}) {
  const kind = resolveKind(scenario, timeOfDay, maxTemperatureC);
  const n = (full: number) => (mini ? Math.ceil(full / 4) : full);
  const size = mini ? 0.5 : 1;
  return (
    <div className="wsa pointer-events-none absolute inset-0 z-[1] overflow-hidden" aria-hidden data-kind={kind} data-mini={mini || undefined} data-paused={paused || undefined}>
      {kind !== "snow" && kind !== "stars" && <div className="wsa-sky" />}
      {kind === "snow" && <Particles count={n(48)} kind="snow" size={size} />}
      {(kind === "rain" || kind === "storm") && <Particles count={n(44)} kind="rain" size={size} />}
      {kind === "storm" && <div className="wsa-flash" />}
      {kind === "wind" && <Particles count={n(26)} kind="wind" size={size} />}
      {kind === "stars" && <Particles count={n(26)} kind="star" size={size} />}
      {kind === "sun" && (
        <>
          <div className="wsa-rays" />
          <div className="wsa-sun" />
          <div className="wsa-flare wsa-flare-a" />
          <div className="wsa-flare wsa-flare-b" />
          <div className="wsa-cl wsa-cl-6" />
          <div className="wsa-cl wsa-cl-7" />
        </>
      )}
      {kind === "clouds" && (
        <>
          <div className="wsa-cl wsa-cl-3" />
          <div className="wsa-cl wsa-cl-1" />
          <div className="wsa-cl wsa-cl-4" />
          <div className="wsa-cl wsa-cl-2" />
          <div className="wsa-cl wsa-cl-5" />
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
