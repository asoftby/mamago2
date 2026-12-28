"use client";

import { useEffect, useState } from "react";
import { ToggleChip } from "@/components/discovery/quickChips";

type OccasionOption = {
  id: string;
  name: string;
  slug: string;
  boostScore: number;
};

interface OccasionPickerProps {
  /** Currently selected occasion IDs */
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  /** Hide occasions that do not apply to the current editor surface. */
  excludeSlugs?: readonly string[];
}

/** Максимум выбранных поводов на событие */
const MAX_SELECTED_OCCASIONS = 2;
const EMPTY_EXCLUDED_SLUGS: readonly string[] = [];

/**
 * Compact pill-chip selector for currently active occasions.
 * Renders nothing if there are no active occasions.
 * Selection is optional — not a required field. 0..2 occasions.
 */
export function OccasionPicker({
  value,
  onChange,
  disabled,
  excludeSlugs = EMPTY_EXCLUDED_SLUGS,
}: OccasionPickerProps) {
  const [occasions, setOccasions] = useState<OccasionOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/occasions/active", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: unknown) => {
        if (cancelled) return;
        if (Array.isArray(data)) {
          setOccasions(data as OccasionOption[]);
        }
      })
      .catch(() => {
        // Graceful degradation — hide the block on error
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleOccasions = occasions.filter(
    (occasion) => !excludeSlugs.includes(occasion.slug),
  );

  useEffect(() => {
    if (occasions.length === 0 || excludeSlugs.length === 0) return;
    const excludedIds = new Set(
      occasions
        .filter((occasion) => excludeSlugs.includes(occasion.slug))
        .map((occasion) => occasion.id),
    );
    const sanitizedValue = value.filter((id) => !excludedIds.has(id));
    if (sanitizedValue.length !== value.length) {
      onChange(sanitizedValue);
    }
  }, [excludeSlugs, occasions, onChange, value]);

  // Don't render anything while loading or if no active occasions
  if (loading || visibleOccasions.length === 0) return null;

  const visibleIds = new Set(visibleOccasions.map((occasion) => occasion.id));
  const limitReached = value.filter((id) => visibleIds.has(id)).length >= MAX_SELECTED_OCCASIONS;

  const toggle = (id: string) => {
    if (disabled) return;
    if (value.includes(id)) {
      onChange(value.filter((v) => v !== id));
      return;
    }
    if (limitReached) return;
    onChange([...value, id]);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-gray-700">Актуальные поводы</p>
      <div className="flex flex-wrap gap-2">
        {visibleOccasions.map((o) => {
          const selected = value.includes(o.id);
          const chipDisabled = disabled || (!selected && limitReached);
          return (
            // Тот же праздничный чип, что и на сайте.
            <ToggleChip
              key={o.id}
              occasionSlug={o.slug}
              active={selected}
              disabled={chipDisabled}
              onClick={() => toggle(o.id)}
            >
              {o.name}
            </ToggleChip>
          );
        })}
      </div>
      <p className="text-xs text-gray-400">
        Необязательно, до {MAX_SELECTED_OCCASIONS} поводов. Повод помогает редактору и влияет на ранжирование в период актуальности.
      </p>
    </div>
  );
}
