"use client";

import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  PARTY_DETAIL_TEXT_MAX,
  getPartyCategoryFieldDefs,
  type PartyCategoryFields,
  type PartyDetailField,
} from "@/lib/offers/partyCategoryDetails";

/** Category fields of a party service from the prototype; every field is optional. */
export function PartyCategoryDetailsFields({ category, value, onChange, isEditable }: {
  category: string | null;
  value: PartyCategoryFields;
  onChange: (next: PartyCategoryFields) => void;
  isEditable: boolean;
}) {
  const fields = getPartyCategoryFieldDefs(category, value);
  if (fields.length === 0) return null;
  const set = (key: string, next: PartyCategoryFields[string] | null) => {
    const copy = { ...value };
    if (next === null || (Array.isArray(next) && next.length === 0) || next === "") delete copy[key];
    else copy[key] = next;
    onChange(copy);
  };
  return (
    <div className="space-y-5" data-testid="party-category-details">
      {fields.map((field) => <FieldRow key={field.key} field={field} value={value} set={set} isEditable={isEditable} />)}
    </div>
  );
}

function FieldRow({ field, value, set, isEditable }: {
  field: PartyDetailField;
  value: PartyCategoryFields;
  set: (key: string, next: PartyCategoryFields[string] | null) => void;
  isEditable: boolean;
}) {
  const id = `party-detail-${field.key}`;
  const current = value[field.key];
  const withOwn = field.kind === "multi" || field.kind === "single" ? field : null;
  const ownKey = withOwn?.ownKey;
  const ownOption = field.kind === "single" ? field.ownOption : undefined;
  const ownInput = withOwn && ownKey && (field.kind === "multi" || (ownOption !== undefined && ownOption === current)) ? (
    <Input
      aria-label={field.kind === "multi" ? `Ещё: ${field.label.toLowerCase()}` : `${field.label}: свой вариант`}
      value={typeof value[ownKey] === "string" ? value[ownKey] as string : ""}
      maxLength={PARTY_DETAIL_TEXT_MAX}
      disabled={!isEditable}
      placeholder={withOwn.ownPlaceholder}
      onChange={(event) => set(ownKey, event.target.value)}
    />
  ) : null;

  if (field.kind === "switch") {
    return (
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor={id}>{field.label}</Label>
          <p className="text-xs text-muted-foreground">{field.onText}</p>
        </div>
        <Switch id={id} checked={current === true} disabled={!isEditable}
          onCheckedChange={(checked) => set(field.key, checked)} />
      </div>
    );
  }
  if (field.kind === "number") {
    return (
      <div className="space-y-1">
        <Label htmlFor={id}>{field.label}, {field.unit}</Label>
        <Input id={id} className="max-w-40" type="number" inputMode="decimal" min={field.min} max={field.max} step={field.step}
          value={typeof current === "number" ? String(current) : ""} disabled={!isEditable}
          onChange={(event) => {
            const raw = event.target.value;
            if (raw === "") { set(field.key, null); return; }
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) set(field.key, Math.min(Math.max(parsed, field.min), field.max));
          }} />
      </div>
    );
  }
  const selected = field.kind === "multi" ? (Array.isArray(current) ? current : []) : (typeof current === "string" ? [current] : []);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{field.label}</p>
      {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
      <ChipsRow
        layout="wrap"
        aria-label={field.label}
        items={field.options.map((option) => ({
          id: option,
          label: option,
          active: selected.includes(option),
          disabled: !isEditable,
          onClick: () => {
            if (field.kind === "multi") {
              set(field.key, selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]);
            } else {
              set(field.key, selected.includes(option) ? null : option);
            }
          },
        }))}
      />
      {ownInput}
    </div>
  );
}
