// Step 4: Format and Conditions
// Inherits Event Wizard Step4DateTime pattern

import { ClassPeopleFields } from "./ClassPeopleFields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipsRow } from "@/components/ui/chips-row";
import { parseClassDurationMinutes } from "@/lib/offers/offerClassSchedule";
import { Checkbox } from "@/components/ui/checkbox";
import { StableCardSelector } from "@/components/ui/stable-card-selector";
import type { OfferFormData, PlaceAmenityKey } from "../types";

interface Step4ConditionsProps {
  data: OfferFormData;
  onChange: (updates: Partial<OfferFormData>) => void;
  isEditable: boolean;
}

export function Step4Conditions({ data, onChange, isEditable }: Step4ConditionsProps) {
  const isActivityProduct =
    data.productType === "ONE_TIME_ACTIVITY" ||
    data.productType === "REGULAR_ACTIVITY";
  const isVisitProduct = data.productType === "PLACE_VISIT";

  const AMENITY_OPTIONS: { key: PlaceAmenityKey; label: string }[] = [
    { key: "parking", label: "Парковка" },
    { key: "cafe", label: "Кафе / буфет" },
    { key: "stroller", label: "Можно с коляской" },
    { key: "changing_table", label: "Пеленальный столик" },
  ];

  const renderPlaceVisitFields = () => {
    const { entryModel, amenities } = data.placeVisitDetails;

    const toggleAmenity = (key: PlaceAmenityKey, checked: boolean) => {
      const next = checked
        ? [...amenities, key]
        : amenities.filter((a) => a !== key);
      onChange({ placeVisitDetails: { ...data.placeVisitDetails, amenities: next } });
    };

    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <Label>Вход</Label>
          <StableCardSelector
            value={entryModel}
            onValueChange={(v: "free" | "paid") =>
              onChange({ placeVisitDetails: { ...data.placeVisitDetails, entryModel: v } })
            }
            options={[
              { value: "free" as const, label: "Бесплатный", description: "Посещение без входного билета" },
              { value: "paid" as const, label: "Платный", description: "Требуется входной билет / плата за вход" },
            ]}
            isEditable={isEditable}
            className="grid grid-cols-2 gap-3"
          />
        </div>

        <div className="space-y-3">
          <Label>Удобства</Label>
          <div className="grid grid-cols-2 gap-3">
            {AMENITY_OPTIONS.map(({ key, label }) => (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-border/70 px-3 py-2.5 text-sm hover:bg-muted/40"
              >
                <Checkbox
                  checked={amenities.includes(key)}
                  onCheckedChange={(checked) => toggleAmenity(key, Boolean(checked))}
                  disabled={!isEditable}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderClassFields = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>
          Продолжительность занятия <span className="text-red-500">*</span>
        </Label>
        <ChipsRow layout="wrap" aria-label="Продолжительность занятия" items={[30, 45, 60, 90, 120].map((minutes) => ({
          id: String(minutes),
          label: `${minutes} мин`,
          active: parseClassDurationMinutes(data.classDuration) === minutes,
          disabled: !isEditable,
          onClick: () => onChange({ classDuration: `${minutes} минут` }),
        }))} />
        <Input
          aria-label="Другая продолжительность"
          placeholder="Другая: например, 1.5 часа"
          value={data.classDuration}
          onChange={(e) => onChange({ classDuration: e.target.value })}
          disabled={!isEditable}
        />
      </div>

      <ClassPeopleFields data={data} onChange={onChange} isEditable={isEditable} />

      <p className="text-sm text-muted-foreground">
        Пробное посещение, разовое занятие, курс и абонемент — это варианты тарифа,
        а не взаимоисключающие форматы предложения. Настройте тарифы в каждой группе расписания.
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold mb-2">Формат и условия</h2>
        <p className="text-muted-foreground">
          Укажите условия, которые помогут родителям спланировать посещение.
        </p>
      </div>

      {!data.offerKind && (
        <div className="text-center py-8 text-muted-foreground">
          <p>Сначала выберите тип предложения на предыдущих шагах</p>
        </div>
      )}

      {isActivityProduct && renderClassFields()}

      {isVisitProduct ? renderPlaceVisitFields() : null}

    </div>
  );
}
