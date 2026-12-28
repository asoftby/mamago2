"use client";

import { AgePolicy } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AGE_RANGES } from "@/features/age/ageRanges";
import { addClassGroupForPricing, type ClassSessionGroup } from "@/lib/offers/offerClassSchedule";
import type { OfferFormData } from "../types";

/** Группы и их возраст. Тарифы и дни этих же групп заполняются на следующих шагах. */
export function ClassGroupsFields({ data, onChange, isEditable }: {
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}) {
  const form = data.schedule.classSchedule;
  const save = (groups: ClassSessionGroup[]) => {
    const ageGroups = AGE_RANGES.map((range) => range.id).filter((id) => groups.some((group) => group.ageGroups?.includes(id)));
    onChange({
      schedule: { ...data.schedule, classSchedule: { ...form, groups } },
      ageGroups,
      agePolicy: ageGroups.length ? AgePolicy.SPECIFIC : AgePolicy.UNKNOWN,
    });
  };
  const patch = (id: string, next: Partial<ClassSessionGroup>) =>
    save(form.groups.map((group) => (group.id === id ? { ...group, ...next } : group)));

  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium">Группы и возраст <span className="text-red-500">*</span></legend>
      {form.groups.map((group, index) => (
        <div key={group.id} className="space-y-3 rounded-2xl border border-border/70 p-4">
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor={`group-name-${group.id}`}>Название группы</Label>
              <Input id={`group-name-${group.id}`} placeholder={`Группа ${index + 1}`} value={group.title ?? ""}
                disabled={!isEditable} onChange={(event) => patch(group.id, { title: event.target.value })} />
            </div>
            <Button type="button" variant="ghost" disabled={!isEditable}
              onClick={() => save(form.groups.filter((item) => item.id !== group.id))}>Убрать</Button>
          </div>
          <ChipsRow layout="wrap" aria-label={`Возраст, группа ${index + 1}`} items={AGE_RANGES.map((range) => {
            const active = group.ageGroups?.includes(range.id) ?? false;
            return {
              id: range.id, label: range.label, active, disabled: !isEditable,
              onClick: () => patch(group.id, {
                ageGroups: active ? group.ageGroups?.filter((id) => id !== range.id) : [...(group.ageGroups ?? []), range.id],
              }),
            };
          })} />
        </div>
      ))}
      <Button type="button" variant="outline" className="w-full rounded-xl border-dashed"
        disabled={!isEditable || form.groups.length >= 30}
        onClick={() => save(addClassGroupForPricing(form).groups)}>+ Группа</Button>
    </fieldset>
  );
}
