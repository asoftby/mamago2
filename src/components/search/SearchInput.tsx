"use client";

import { Loader2 } from "@/components/icons/solar";
import { CloseIcon, SearchIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

export function SearchInput({
  value,
  onChange,
  loading,
}: {
  value: string;
  onChange: (v: string) => void;
  loading: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-14 w-full items-center gap-3 rounded-full border border-[#CFC8BF] bg-white px-5",
        "transition-colors focus-within:border-[#EF8759]",
      )}
    >
      <SearchIcon className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden />
      <input
        // Поле монтируется вместе с окном, поэтому курсор стоит сразу при открытии.
        autoFocus
        type="text"
        inputMode="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Поиск событий, мест, маршрутов"
        className="min-w-0 flex-1 bg-transparent text-base text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {value.length > 0 ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-md p-0.5 text-neutral-400",
            "transition-colors hover:text-neutral-800",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20",
          )}
          aria-label="Очистить поле"
        >
          <CloseIcon className="h-[18px] w-[18px] shrink-0" aria-hidden />
        </button>
      ) : null}
      {loading ? (
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-neutral-400" aria-label="Загрузка" />
      ) : null}
    </div>
  );
}
