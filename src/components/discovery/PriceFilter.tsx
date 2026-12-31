"use client";

import * as React from "react";
import { renderPriceWithIcon } from "@/components/icons/BelarusianRubleIcon";
import { formatPrice } from "@/lib/formatters/format-price";
import { cn } from "@/lib/utils";
import { filterPillClass } from "./filterStyles";

export type PriceDistribution = {
  max: number | null;
  maxPrice: number | null;
  minPaid: number | null;
  step: number | null;
  buckets: Array<{ from: number; to: number; count: number }>;
};

type PriceRangeValue = {
  min: number | null;
  max: number | null;
};

/** In a single-price range, keep the immovable thumbs at the track ends. */
export function priceThumbPercent(thumb: "min" | "max", value: number, lower: number, upper: number): number {
  if (upper <= lower) return thumb === "min" ? 0 : 100;
  return Math.min(100, Math.max(0, ((value - lower) / (upper - lower)) * 100));
}

function PriceRangeControl({
  distribution,
  value,
  onChange,
  showHistogram = true,
  inactive = false,
}: {
  distribution: PriceDistribution;
  value: PriceRangeValue;
  onChange: (next: PriceRangeValue) => void;
  showHistogram?: boolean;
  inactive?: boolean;
}) {
  const trackRef = React.useRef<HTMLDivElement>(null);
  // Integer thumb positions enclose fractional prices without excluding events.
  const lower = Math.floor(distribution.minPaid ?? 0);
  const upper = Math.ceil(distribution.maxPrice ?? distribution.max ?? lower);
  const locked = lower >= upper;
  const disabled = inactive || locked;
  const minValue = Math.min(upper, Math.max(lower, value.min ?? lower));
  const maxValue = Math.max(minValue, Math.min(upper, value.max ?? upper));
  const peak = Math.max(1, ...distribution.buckets.map((item) => item.count));
  const minPercent = priceThumbPercent("min", minValue, lower, upper);
  const maxPercent = priceThumbPercent("max", maxValue, lower, upper);
  const emit = (thumb: "min" | "max", raw: number) => {
    if (disabled) return;
    if (thumb === "min") {
      const nextMin = Math.min(maxValue, Math.max(lower, raw));
      onChange({ min: nextMin <= lower ? null : nextMin, max: maxValue >= upper ? null : maxValue });
    } else {
      const nextMax = Math.max(minValue, Math.min(upper, raw));
      onChange({ min: minValue <= lower ? null : minValue, max: nextMax >= upper ? null : nextMax });
    }
  };
  const valueFromPointer = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (disabled || !rect || rect.width <= 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.min(upper, Math.max(lower, lower + Math.round(ratio * (upper - lower))));
  };
  const moveNearestThumb = (clientX: number) => {
    const next = valueFromPointer(clientX);
    if (next == null) return;
    emit(Math.abs(next - minValue) <= Math.abs(next - maxValue) ? "min" : "max", next);
  };
  const handleThumbPointer = (thumb: "min" | "max", event: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = valueFromPointer(event.clientX);
    if (next != null) emit(thumb, next);
  };
  const handleThumbMove = (thumb: "min" | "max", event: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const next = valueFromPointer(event.clientX);
    if (next != null) emit(thumb, next);
  };
  const handleThumbKey = (thumb: "min" | "max", event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const current = thumb === "min" ? minValue : maxValue;
    const next = event.key === "Home" ? lower : event.key === "End" ? upper
      : event.key === "ArrowLeft" || event.key === "ArrowDown" ? Math.max(lower, current - 1)
      : event.key === "ArrowRight" || event.key === "ArrowUp" ? Math.min(upper, current + 1) : null;
    if (next == null) return;
    event.preventDefault();
    emit(thumb, next);
  };

  return (
    <div className={cn("space-y-4", inactive && "opacity-40")} aria-disabled={disabled}>
      <div className="relative pt-2">
        {showHistogram && distribution.buckets.length > 0 && <div className="flex h-24 items-end gap-1 px-5" aria-hidden>
          {distribution.buckets.map((bucket, index) => {
            const midpoint = (bucket.from + bucket.to) / 2;
            const selected = midpoint >= minValue && midpoint <= maxValue;
            return (
              <span
                key={`${bucket.from}-${bucket.to}-${index}`}
                className={cn(
                  "min-w-0 flex-1 rounded-t-[3px] transition-colors",
                  selected ? "bg-primary" : "bg-primary/20",
                )}
                style={{ height: `${Math.max(4, (bucket.count / peak) * 100)}%` }}
              />
            );
          })}
        </div>}

        <div
          ref={trackRef}
          className={cn("relative mx-5 h-12 touch-none select-none", disabled && "pointer-events-none")}
          onPointerDown={(event) => moveNearestThumb(event.clientX)}
        >
          <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-primary/25" />
          <div
            className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-primary"
            style={{
              left: `${minPercent}%`,
              right: `${100 - maxPercent}%`,
            }}
          />

          {(["min", "max"] as const).map((thumb) => {
            const current = thumb === "min" ? minValue : maxValue;
            return (
              <button
                key={thumb}
                type="button"
                role="slider"
                aria-label={thumb === "min" ? "Минимальная цена" : "Максимальная цена"}
                aria-valuemin={thumb === "min" ? lower : minValue}
                aria-valuemax={thumb === "min" ? maxValue : upper}
                aria-valuenow={current}
                aria-valuetext={formatPrice(current)}
                aria-disabled={disabled}
                disabled={disabled}
                className={cn(
                  "absolute top-1/2 z-10 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-9 sm:w-9",
                  "border-2 border-primary bg-background shadow-[0_6px_20px_rgba(0,0,0,0.14)]",
                  "outline-none transition-transform hover:scale-105",
                  "focus-visible:ring-4 focus-visible:ring-primary/20",
                  "active:scale-95",
                )}
                style={{ left: `${thumb === "min" ? minPercent : maxPercent}%` }}
                onPointerDown={(event) => handleThumbPointer(thumb, event)}
                onPointerMove={(event) => handleThumbMove(thumb, event)}
                onKeyDown={(event) => handleThumbKey(thumb, event)}
              >
                <span className="sr-only">
                  {thumb === "min" ? "Минимальная цена" : "Максимальная цена"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="flex max-w-[calc(50%-0.375rem)] flex-col items-center gap-2">
          <span className="text-center text-xs font-normal text-muted-foreground">Минимум</span>
          <div className="inline-flex h-9 max-w-full items-center justify-center rounded-full border border-border bg-white px-4 text-sm font-normal text-foreground">
            {renderPriceWithIcon(formatPrice(value.min == null ? (distribution.minPaid ?? minValue) : minValue), { iconSize: "text" })}
          </div>
        </div>
        <div className="flex max-w-[calc(50%-0.375rem)] flex-col items-center gap-2">
          <span className="text-center text-xs font-normal text-muted-foreground">Максимум</span>
          <div className="inline-flex h-9 max-w-full items-center justify-center rounded-full border border-border bg-white px-4 text-sm font-normal text-foreground">
            {renderPriceWithIcon(formatPrice(value.max == null ? (distribution.maxPrice ?? maxValue) : maxValue), { iconSize: "text" })}
          </div>
        </div>
      </div>
    </div>
  );
}

type PriceValue = { free: boolean; priceMin: number | null; priceMax: number | null };

/** «Цена» of every filter window: «Бесплатно» and the range with its histogram. */
export function PriceFilter({ distribution, freeAvailable, value, onChange }: {
  distribution: PriceDistribution;
  freeAvailable: boolean;
  value: PriceValue;
  onChange: (next: PriceValue) => void;
}) {
  if (!freeAvailable && distribution.max == null && !value.free && value.priceMin == null && value.priceMax == null) return null;
  return (
    <fieldset className="space-y-4">
      <legend>Цена</legend>
      {(freeAvailable || value.free) && <button
        type="button"
        aria-pressed={value.free}
        className={filterPillClass(value.free)}
        onClick={() => onChange({ free: !value.free, priceMin: null, priceMax: null })}
      >
        Бесплатно
      </button>}

      {distribution.minPaid != null && distribution.maxPrice != null && (
        <PriceRangeControl
          distribution={distribution}
          value={{ min: value.priceMin, max: value.priceMax }}
          inactive={value.free}
          showHistogram={distribution.buckets.some(bucket => bucket.count > 0)}
          onChange={(next) => onChange({ free: false, priceMin: next.min, priceMax: next.max })}
        />
      )}
    </fieldset>
  );
}
