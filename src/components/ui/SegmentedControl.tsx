"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  className?: string;
}

/**
 * Единый переключатель «одно из нескольких»: кремовая дорожка и белый
 * бегунок, который переезжает к выбранному пункту. Пункты равной ширины.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
}: SegmentedControlProps<T>) {
  const index = options.findIndex((option) => option.value === value);

  return (
    <div role="group" aria-label={ariaLabel} className={cn("rounded-full bg-[#F6F1E9] p-1", className)}>
      <div className="relative grid auto-cols-fr grid-flow-col">
        {index >= 0 ? (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 rounded-full bg-white shadow-[0_1px_4px_rgba(20,18,16,0.14)] transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${100 / options.length}%`, transform: `translateX(${index * 100}%)` }}
          />
        ) : null}
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className="relative h-12 cursor-pointer touch-manipulation whitespace-nowrap rounded-full px-3 text-[16px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
