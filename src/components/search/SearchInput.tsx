"use client";

import { useRef, useEffect } from "react";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function SearchInput({
  value,
  onChange,
  loading,
  open,
  variant = "field",
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  loading: boolean;
  open: boolean;
  /**
   * field — framed input (legacy look).
   * panel — Apple-style search panel: soft grey pill on phones, large underlined line on ≥ sm.
   */
  variant?: "field" | "panel";
  placeholder?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const panel = variant === "panel";

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      ref.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  return (
    <div
      className={cn(
        "flex w-full items-center",
        panel
          ? cn(
              "h-12 gap-2.5 rounded-[14px] bg-[#F2EFEA] px-3.5",
              "sm:h-16 sm:gap-3.5 sm:rounded-none sm:border-b sm:border-[rgba(20,18,16,0.10)] sm:bg-transparent sm:px-0",
            )
          : cn(
              "gap-3 rounded-xl border border-neutral-200 bg-white px-5 py-4 shadow-sm",
              "transition-[box-shadow,border-color] focus-within:border-neutral-300 focus-within:shadow-md",
            ),
      )}
    >
      <Search
        className={cn("shrink-0", panel ? "h-5 w-5 text-[#6b635a] sm:h-6 sm:w-6" : "h-5 w-5 text-neutral-400")}
        aria-hidden
      />
      <input
        ref={ref}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Поиск событий, мест, маршрутов"}
        aria-label="Поиск"
        className={cn(
          "min-w-0 flex-1 bg-transparent text-neutral-900 focus:outline-none",
          panel
            ? "text-[17px] placeholder:text-[#8a8279] sm:text-[28px] sm:font-medium sm:tracking-[-0.01em]"
            : "text-base placeholder:text-neutral-400",
        )}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {value.length > 0 ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className={cn(
            "inline-flex shrink-0 items-center justify-center text-neutral-400",
            "transition-colors hover:text-neutral-800",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20",
            panel ? "h-8 w-8 rounded-full" : "rounded-md p-0.5",
          )}
          aria-label="Очистить поле"
        >
          <X className="h-[18px] w-[18px] shrink-0" strokeWidth={2.5} aria-hidden />
        </button>
      ) : null}
      {loading ? (
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-neutral-400" aria-label="Загрузка" />
      ) : null}
    </div>
  );
}
