"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarIcon, ChevronRightIcon, TemperatureIcon, UmbrellaIcon, WindIcon } from "@/components/icons/solar";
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
  /** `false` — a plain detail card: no progress bar, auto-close, pause or «next». */
  story?: boolean;
}

/**
 * Single-slide «Погода» story. Same shell as {@link StoryModal}: blurred backdrop,
 * floating close button and white progress bar. The whole card (desktop) or
 * screen (mobile) is the weather animation; city, icon, temperature, details,
 * advice and the CTA sit on top of it.
 */
export function WeatherStoryModal({ model, onClose, onComplete, story = true }: WeatherStoryModalProps) {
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
      if (story && event.key === "ArrowRight") (onComplete ?? onClose)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onComplete, story]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose();
    },
    [onClose],
  );

  const meta = [
    { icon: TemperatureIcon, text: model.feelsLikeLabel },
    { icon: CalendarIcon, text: model.rangeLabel },
    { icon: UmbrellaIcon, text: model.precipitationLabel },
    { icon: WindIcon, text: model.windLabel },
  ].filter((row): row is { icon: typeof TemperatureIcon; text: string } => Boolean(row.text));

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

      {/* One full-bleed weather card: the animation is the background of the whole story. */}
      <div
        className={cn(
          "relative overflow-hidden select-none bg-gradient-to-b from-[#2F4A63] to-[#16273A] text-white shadow-2xl",
          "md:rounded-3xl md:max-w-[780px] md:w-full md:h-[560px] md:mx-8",
          "max-md:fixed max-md:inset-0 max-md:h-[100dvh]",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <WeatherStoryAnimation
          scenario={model.scenario}
          timeOfDay={model.timeOfDay}
          maxTemperatureC={model.maxTemperatureC}
        />
        {/* Light skies (sun, clouds, wind) are almost white: a soft scrim over the
            whole card keeps the text readable without hiding the animation. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-b from-[rgba(12,20,32,0.22)] via-[rgba(12,20,32,0.34)] to-[rgba(12,20,32,0.62)]"
        />

        {story ? (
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
        ) : null}

        {/* Tap/click anywhere over the card pauses or resumes, like the stories viewer. */}
        {story ? (
          <button
            type="button"
            className="absolute inset-x-0 bottom-0 top-[72px] z-[3] cursor-pointer"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? "Продолжить сторис" : "Поставить сторис на паузу"}
            aria-pressed={paused}
          />
        ) : null}

        <div
          className={cn(
            "pointer-events-none absolute inset-0 z-[4] flex flex-col items-center px-6 text-center [text-shadow:0_1px_8px_rgba(0,0,0,0.28)]",
            "pt-10 pb-6 max-md:pt-[calc(env(safe-area-inset-top)+64px)] max-md:pb-[calc(env(safe-area-inset-bottom)+16px)]",
          )}
        >
          {/* my-auto (not justify-center) keeps the top reachable if a short window overflows.
              The scroller takes pointer events so short screens can scroll it; a tap on it
              still toggles pause like the button underneath (keyboard uses that button). */}
          <div
            className="pointer-events-auto flex min-h-0 w-full flex-1 cursor-pointer flex-col items-center overflow-y-auto overscroll-contain"
            onClick={() => setPaused((value) => !value)}
          >
            <div className="my-auto flex flex-col items-center gap-2">
              <p className="text-[15px] font-semibold tracking-[0.02em] text-white">{model.cityName}</p>
              <HeroMoodIcon
                scenario={model.scenario}
                timeOfDay={model.timeOfDay}
                maxTemperatureC={model.maxTemperatureC}
                size={84}
              />
              {model.temperatureLabel ? (
                <p className="font-heading text-[64px] leading-none tracking-[-0.03em]">{model.temperatureLabel}</p>
              ) : null}
              <p className="text-[15px] font-medium text-white/85">{model.conditionLabel}</p>
              {meta.length > 0 ? (
                // Centered as a block, rows left-aligned so icons form one column.
                <div className="mt-4 space-y-2 text-left">
                  {meta.map(({ icon: Icon, text }) => (
                    <div key={text} className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-white/75" aria-hidden />
                      <span className="text-[13px] text-white/90">{text}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              {model.advice ? (
                <p className="mt-4 max-w-[34ch] font-serif text-[17px] italic leading-[1.5] text-white">{model.advice}</p>
              ) : null}
            </div>
          </div>

          <div className="pointer-events-auto w-full shrink-0 pt-4 md:max-w-[420px]">
            {/* Same translucent primary «glass» as the event card CTA on the cover. */}
            <Link
              href={`/${model.citySlug}/events?preset=today`}
              onClick={onClose}
              className="flex h-11 w-full items-center justify-center rounded-2xl bg-primary/85 text-[14px] font-semibold text-primary-foreground shadow-[0_1px_4px_rgba(20,18,16,0.10)] backdrop-blur-[6px] transition-all [text-shadow:none] hover:bg-primary-hover active:scale-[0.98]"
            >
              Куда пойти сегодня
            </Link>
          </div>
        </div>

        {/* Next-story arrow, same look as the regular stories viewer. */}
        {story ? (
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
            <ChevronRightIcon className="h-5 w-5 md:h-4 md:w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
