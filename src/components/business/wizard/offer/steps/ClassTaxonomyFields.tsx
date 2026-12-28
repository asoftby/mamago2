"use client";

import { useState } from "react";
import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CLASS_DIRECTIONS, CLASS_LANGUAGES, CLASS_LANGUAGE_SECTION, CLASS_TAXONOMY_LIMIT, CLASS_TAXONOMY_TEXT,
} from "@/lib/offers/classTaxonomy";
import type { OfferFormData } from "../types";

/** Чипы из списка плюс свои варианты через запятую. */
function TaxonomyField({ label, options, value, onChange, disabled }: {
  label: string; options: readonly string[]; value: string[];
  onChange: (value: string[]) => void; disabled: boolean;
}) {
  const own = value.filter((item) => !options.includes(item));
  const [text, setText] = useState(own.join(", "));
  const picked = value.filter((item) => options.includes(item));
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <ChipsRow layout="wrap" aria-label={label} items={options.map((option) => {
        const active = picked.includes(option);
        return {
          id: option, label: option, active, disabled: disabled || (!active && value.length >= CLASS_TAXONOMY_LIMIT),
          onClick: () => onChange(active ? value.filter((item) => item !== option) : [...value, option]),
        };
      })} />
      <Input aria-label={`${label}: свой вариант`} placeholder="Свой вариант, через запятую" value={text || own.join(", ")}
        disabled={disabled} onChange={(event) => {
          setText(event.target.value);
          const extra = event.target.value.split(",").map((item) => item.trim().slice(0, CLASS_TAXONOMY_TEXT))
            .filter((item) => item && !options.includes(item));
          onChange([...picked, ...extra].slice(0, CLASS_TAXONOMY_LIMIT));
        }} />
    </div>
  );
}

/** «Язык» и «Направление» для разделов «Языки», «Наука», «IT». */
export function ClassTaxonomyFields({ slugs, data, onChange, isEditable }: {
  slugs: string[];
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}) {
  const directions = slugs.flatMap((slug) => CLASS_DIRECTIONS[slug] ?? []);
  return (
    <>
      {slugs.includes(CLASS_LANGUAGE_SECTION) ? (
        <TaxonomyField label="Язык" options={CLASS_LANGUAGES} value={data.classLanguages}
          onChange={(classLanguages) => onChange({ classLanguages })} disabled={!isEditable} />
      ) : null}
      {directions.length ? (
        <TaxonomyField label="Направление" options={directions} value={data.classDirections}
          onChange={(classDirections) => onChange({ classDirections })} disabled={!isEditable} />
      ) : null}
    </>
  );
}
