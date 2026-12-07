"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronRight, Thermometer, Umbrella, Wind } from "lucide-react";
import { cn } from "@/lib/utils";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { HeroMoodIcon } from "@/features/hero-weather/ui/HeroMoodIcon";
import type { WeatherStoryModel } from "@/features/hero-weather/lib/weather-story-model";
import { StoryProgress } from "./StoryProgress";
import { WeatherStoryAnimation } from "./WeatherStoryAnimation";

const WEATHER_STORY_DURATION_MS = 8000;

interface WeatherStoryModalProps {
  model: WeatherStoryModel;
  onClose: () => void;
  /** Progress ran out: continue to the next topic instead of just closing. */
  onComplete?: () => void;
}

/**
 * Single-slide «Погода» story. Same shell as {@link StoryModal}: blurred backdrop,
 * floating close button, desktop 2-column card / mobile fullscreen 40/60 split,
 * white progress bar over the visual and the same typography in the content zone.
 */
export function WeatherStoryModal({ model, onClose, onComplete }: WeatherStoryModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  // Scroll lock — identical to StoryModal (iOS-safe: fixed + saved scrollY).
  useEffect(() => {
    const scrollY = window.scrollY;
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    return () => {
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.width = "";
      window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") (onComplete ?? onClose)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onComplete]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose();
    },
    [onClose],
  );

  const meta = [
    { icon: Thermometer, text: model.feelsLikeLabel },
    { icon: CalendarDays, text: model.rangeLabel },
    { icon: Umbrella, text: model.precipitationLabel },
    { icon: Wind, text: model.windLabel },
  ].filter((row): row is { icon: typeof Thermometer; text: string } => Boolean(row.text));

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Погода: ${model.headline}`}
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ background: "rgba(10,10,10,0.72)", backdropFilter: "blur(10px)" }}
      onClick={handleBackdropClick}
    >
      <ModalCloseButton
        onClick={onClose}
        className={cn(
          "absolute z-[60]",
          "md:top-6 md:right-6",
          "h-11 w-11 md:h-10 md:w-10",
          "max-md:top-[calc(env(safe-area-inset-top)+32px)] max-md:right-4",
        )}
      />

      <div
        className={cn(
          "relative overflow-hidden bg-white shadow-2xl",
          "md:flex md:rounded-3xl md:max-w-[780px] md:w-full md:h-[560px] md:mx-8",
          "max-md:fixed max-md:inset-0 max-md:grid max-md:grid-rows-[40fr_60fr] max-md:h-[100dvh]",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ══ Visual panel ══ */}
        <div
          className={cn(
            "relative overflow-hidden select-none bg-gradient-to-b from-[#2F4A63] to-[#16273A] text-white",
            "md:w-[52%] md:h-full md:shrink-0",
            "max-md:h-full max-md:min-h-0",
          )}
        >
          <div
            className={cn(
              "absolute inset-x-0 z-[5]",
              "md:top-0 md:pt-3",
              "max-md:top-[calc(env(safe-area-inset-top)+8px)]",
            )}
          >
            <StoryProgress
              total={1}
              current={0}
              progressKey={0}
              paused={paused}
              durationMs={WEATHER_STORY_DURATION_MS}
              onComplete={onComplete ?? onClose}
            />
          </div>

          <WeatherStoryAnimation
            scenario={model.scenario}
            timeOfDay={model.timeOfDay}
            maxTemperatureC={model.maxTemperatureC}
          />

          <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2 px-6 pt-8 text-center">
            <HeroMoodIcon
              scenario={model.scenario}
              timeOfDay={model.timeOfDay}
              maxTemperatureC={model.maxTemperatureC}
              size={112}
              className="max-md:scale-75"
            />
            {model.temperatureLabel ? (
              <p className="font-heading text-[64px] leading-none tracking-[-0.03em] md:text-[84px]">{model.temperatureLabel}</p>
            ) : null}
            <p className="text-[15px] font-medium text-white/80">{model.conditionLabel}</p>
          </div>

          {/* Tap/click over the visual pauses or resumes, like the stories viewer on desktop. */}
          <button
            type="button"
            className="absolute inset-x-0 bottom-0 top-[72px] z-[6] cursor-pointer"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? "Продолжить сторис" : "Поставить сторис на паузу"}
            aria-pressed={paused}
          />

          {/* Next-story arrow, same look as the regular stories viewer. */}
          <button
            type="button"
            onClick={onComplete ?? onClose}
            className={cn(
              "absolute right-3 top-1/2 z-[7] -translate-y-1/2",
              "flex h-11 w-11 items-center justify-center rounded-full md:h-9 md:w-9",
              "border border-white/10 bg-black/30 text-white backdrop-blur-sm transition-all hover:bg-black/50",
            )}
            aria-label="Вперёд"
          >
            <ChevronRight className="h-5 w-5 md:h-4 md:w-4" />
          </button>
        </div>

        {/* ══ Content zone ══ */}
        <div
          className={cn(
            "bg-white",
            "md:flex-1 md:overflow-y-auto",
            "max-md:flex max-md:flex-col max-md:h-full max-md:min-h-0 max-md:overflow-hidden",
          )}
        >
          <div className={cn("flex flex-col px-6 py-6 gap-0", "md:h-full", "max-md:flex-1 max-md:min-h-0")}>
            <div className="max-md:flex-1 max-md:min-h-0 max-md:overflow-y-auto max-md:overscroll-contain">
              <p className="mb-4 text-[11px] font-medium tracking-[0.18em] text-neutral-400">
                ПОГОДА · {model.cityName.toUpperCase()}
              </p>
              <h3 className="text-[18px] font-semibold text-neutral-900 leading-snug mb-4">{model.headline}</h3>
              {meta.length > 0 ? (
                <div className="space-y-2 mb-4">
                  {meta.map(({ icon: Icon, text }) => (
                    <div key={text} className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-neutral-300" aria-hidden />
                      <span className="text-[13px] text-neutral-500">{text}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {model.advice ? (
                <p className="mt-2 mb-5 text-[15px] leading-[1.6] text-neutral-600">{model.advice}</p>
              ) : null}
            </div>

            <div className="max-md:hidden md:flex-1 md:min-h-[16px]" />

            <div className="max-md:shrink-0 max-md:pt-3 max-md:pb-[calc(env(safe-area-inset-bottom)+16px)]">
              <Link
                href={`/${model.citySlug}/events?preset=today`}
                onClick={onClose}
                className="flex h-11 w-full items-center justify-center rounded-2xl bg-primary text-[14px] font-semibold text-primary-foreground transition-all hover:bg-primary-hover active:scale-[0.98]"
              >
                Куда пойти сегодня
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
