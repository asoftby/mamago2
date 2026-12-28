"use client";

import { Button } from "@/components/ui/button";
import { ChipsRow } from "@/components/ui/chips-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addClassGroupForPricing, newClassScheduleId, type ClassSessionGroup } from "@/lib/offers/offerClassSchedule";
import type { OfferFormData } from "../types";

const TARIFF_TYPES = [
  { unit: "занятие", label: "Разовое", title: "Разовое занятие" },
  { unit: "абонемент", label: "Абонемент", title: "Абонемент" },
  { unit: "пробное", label: "Пробное", title: "Пробное занятие" },
] as const;

/** Same OfferClassGroup tariff objects used by schedule; no shadow pricing state. */
export function ClassTariffsEditor({ data, onChange, isEditable }: {
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}) {
  const updateGroup = (id: string, patch: Partial<ClassSessionGroup>) => {
    onChange({ schedule: {
      ...data.schedule, classSchedule: {
        ...data.schedule.classSchedule,
        groups: data.schedule.classSchedule.groups.map(group => group.id === id
          ? { ...group, ...patch } : group),
      },
    } });
  };
  const addGroup = () => {
    onChange({ schedule: {
      ...data.schedule,
      classSchedule: addClassGroupForPricing(data.schedule.classSchedule),
    } });
  };
  return (
    <section className="space-y-4" aria-label="Тарифы занятий">
      <div>
        <h2 className="text-xl font-semibold">Тарифы групп</h2>
        <p className="text-sm text-muted-foreground">
          Создайте группу и укажите её тариф. Дни занятий, время и количество мест
          настроите на следующем шаге «Расписание».
        </p>
      </div>
      {data.schedule.classSchedule.groups.length === 0 &&
        <p className="text-sm text-muted-foreground">
          Добавьте первую группу и укажите её цену, чтобы перейти к расписанию.
        </p>}
      {data.schedule.classSchedule.groups.map((group, groupIndex) => (
        <div key={group.id} className="space-y-3 rounded-xl border border-border/70 p-3">
          <h3 className="font-medium">{group.title?.trim() || `Группа ${groupIndex + 1}`}</h3>
          {(group.tariffs ?? []).map((tariff, index) => (
            <div key={tariff.id} className="space-y-2 rounded-lg border border-border/60 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Тариф {index + 1}</span>
                <Button type="button" size="sm" variant="ghost" disabled={!isEditable}
                  onClick={() => updateGroup(group.id, {
                    tariffs: (group.tariffs ?? []).filter(item => item.id !== tariff.id),
                  })}>Удалить</Button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <ChipsRow layout="wrap" aria-label={`Тип тарифа ${index + 1}`} items={TARIFF_TYPES.map((type) => ({
                    id: type.unit, label: type.label, active: tariff.unit === type.unit, disabled: !isEditable,
                    onClick: () => updateGroup(group.id, { tariffs: (group.tariffs ?? []).map(item => item.id === tariff.id
                      ? { ...item, unit: type.unit, title: !item.title || TARIFF_TYPES.some(t => t.title === item.title) ? type.title : item.title,
                        ...(type.unit === "абонемент" ? { visitsCount: item.visitsCount && item.visitsCount > 1 ? item.visitsCount : 8, periodDays: item.periodDays ?? 30 }
                          : { visitsCount: 1, periodDays: null }) }
                      : item) }),
                  }))} />
                </div>
                {([
                  ["title", "Название", tariff.title],
                  ["price", "Цена, BYN (0 — бесплатно)", tariff.price],
                ] as const).map(([field, label, value]) => (
                  <div key={field} className="space-y-1">
                    <Label htmlFor={`tariff-${group.id}-${tariff.id}-${field}`}>{label}</Label>
                    <Input id={`tariff-${group.id}-${tariff.id}-${field}`} value={value}
                      disabled={!isEditable} onChange={event => updateGroup(group.id, {
                        tariffs: (group.tariffs ?? []).map(item => item.id === tariff.id
                          ? { ...item, [field]: event.target.value } : item),
                      })} />
                  </div>
                ))}
                {tariff.unit === "абонемент" && ([
                  ["periodDays", "Срок, дней", tariff.periodDays],
                  ["visitsCount", "Посещений", tariff.visitsCount],
                ] as const).map(([field, label, value]) => (
                  <div key={field} className="space-y-1">
                    <Label htmlFor={`tariff-${group.id}-${tariff.id}-${field}`}>{label}</Label>
                    <Input id={`tariff-${group.id}-${tariff.id}-${field}`} type="number" min={1}
                      max={field === "periodDays" ? 366 : 365}
                      value={value ?? ""} disabled={!isEditable}
                      onChange={event => updateGroup(group.id, {
                        tariffs: (group.tariffs ?? []).map(item => item.id === tariff.id
                          ? { ...item, [field]: event.target.value ? Number(event.target.value) : null } : item),
                      })} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline"
            disabled={!isEditable || (group.tariffs?.length ?? 0) >= 12}
            onClick={() => updateGroup(group.id, { tariffs: [
              ...(group.tariffs ?? []),
              { id: newClassScheduleId(), title: "", price: "", unit: "занятие",
                periodDays: null, visitsCount: 1 },
            ] })}>
            + Добавить тариф
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" disabled={!isEditable || data.schedule.classSchedule.groups.length >= 30}
        onClick={addGroup}>
        + Добавить группу и тариф
      </Button>
    </section>
  );
}
