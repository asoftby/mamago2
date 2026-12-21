"use client";

import type { ReactNode } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { isOwnValue, ownValue, ownValueText, type ClassChoice } from "@/lib/offers/classCatalog";
import { copyClassGroup, groupName, removeClassGroup } from "../../classOfferForm";
import type { OfferFormData } from "../../types";

export interface ClassBlockProps {
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}

export interface ClassGroupBlockProps extends ClassBlockProps {
  activeGroupId: string | null;
  onActiveGroupChange: (id: string) => void;
}

export function Field({ label, labelNode, required, hint, children }: {
  label: string;
  /** Видимая подпись, если в ней есть знак валюты. */
  labelNode?: ReactNode;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-sm font-medium">
        {labelNode ?? label} {required ? <span className="text-red-500">*</span> : null}
      </p>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function BlockTitle({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <h3 className="text-base font-semibold">{title}</h3>
      {text ? <p className="text-sm text-muted-foreground">{text}</p> : null}
    </div>
  );
}

export function SingleChoice<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <ChipsRow
      layout="wrap"
      aria-label={label}
      items={options.map((option) => ({
        id: option.value,
        label: option.label,
        active: value === option.value,
        disabled,
        onClick: () => onChange(option.value),
      }))}
    />
  );
}

/** Несколько значений справочника и, если разрешено, одно своё (`own:Текст`). */
export function MultiChoice({ label, options, values, onChange, disabled, ownPlaceholder }: {
  label: string;
  options: readonly ClassChoice[];
  values: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  /** Задан — показываем «Свой вариант». */
  ownPlaceholder?: string;
}) {
  const own = values.find(isOwnValue);
  const toggle = (slug: string) =>
    onChange(values.includes(slug) ? values.filter((value) => value !== slug) : [...values, slug]);
  return (
    <div className="space-y-2">
      <ChipsRow
        layout="wrap"
        aria-label={label}
        items={[
          ...options.map((option) => ({
            id: option.slug,
            label: option.label,
            active: values.includes(option.slug),
            disabled,
            onClick: () => toggle(option.slug),
          })),
          ...(ownPlaceholder
            ? [{
                id: "own",
                label: "Свой вариант",
                active: own !== undefined,
                disabled,
                onClick: () => onChange(own === undefined ? [...values, ownValue("")] : values.filter((value) => value !== own)),
              }]
            : []),
        ]}
      />
      {own !== undefined ? (
        <Input
          aria-label={`${label}: свой вариант`}
          placeholder={ownPlaceholder}
          maxLength={70}
          value={ownValueText(own)}
          disabled={disabled}
          onChange={(event) => onChange(values.map((value) => (value === own ? ownValue(event.target.value) : value)))}
        />
      ) : null}
    </div>
  );
}

export function Stepper({ label, value, min, max, onChange, disabled }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="icon" aria-label={`${label}: меньше`}
        disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus className="h-4 w-4" />
      </Button>
      <Input
        aria-label={label}
        inputMode="numeric"
        className="w-16 text-center"
        value={String(value)}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value.replace(/\D/g, ""));
          onChange(Math.min(max, Math.max(min, next || min)));
        }}
      />
      <Button type="button" variant="outline" size="icon" aria-label={`${label}: больше`}
        disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

/** Рамка группы с вкладками: всё внутри относится только к открытой группе. */
export function GroupBox({ title, text, data, onChange, isEditable, activeGroupId, onActiveGroupChange, children }:
  ClassGroupBlockProps & { title: string; text: string; children: ReactNode }) {
  const groups = data.schedule.classSchedule.groups;
  const addGroup = () => {
    const { id, patch } = copyClassGroup(data, activeGroupId);
    onChange(patch);
    onActiveGroupChange(id);
  };
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl border-2 border-[#EF8759]/50">
      <div className="border-b border-[#EF8759]/20 bg-[#EF8759]/5 px-4 py-3">
        <BlockTitle title={title} text={text} />
      </div>
      <div className="space-y-5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ChipsRow
            layout="wrap"
            aria-label="Группы"
            items={groups.map((group, index) => ({
              id: group.id,
              label: groupName(group, index),
              active: group.id === activeGroupId,
              onClick: () => onActiveGroupChange(group.id),
            }))}
          />
          <Button type="button" variant="outline" size="sm" disabled={!isEditable || groups.length >= 30} onClick={addGroup}>
            <Plus className="mr-1 h-4 w-4" /> Группа
          </Button>
          {groups.length > 1 && activeGroupId ? (
            <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive"
              disabled={!isEditable}
              onClick={() => {
                const next = groups.find((group) => group.id !== activeGroupId);
                onChange(removeClassGroup(data, activeGroupId));
                if (next) onActiveGroupChange(next.id);
              }}>
              <Trash2 className="mr-1 h-4 w-4" /> Удалить группу
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          У каждой группы свой возраст, расписание и тарифы. Новая группа копирует открытую.
        </p>
        {children}
      </div>
    </section>
  );
}
