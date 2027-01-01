"use client";

import { Plus, Trash2 } from "@/components/icons/solar";
import { WizardRichTextField } from "@/components/business/wizard/shared/WizardRichTextField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { BYN_SYMBOL } from "@/lib/formatters/format-price";
import { tariffPriceNumber } from "@/lib/offers/classDisplay";
import type { ClassTariffKind } from "@/lib/offers/offerClassSchedule";
import { tariffOfKind, withClassGroups, type ClassTariff } from "../classOfferForm";
import { Field, GroupBox, SingleChoice, Stepper, type ClassGroupBlockProps } from "./class/fields";

const KINDS: ReadonlyArray<{ value: ClassTariffKind; label: string }> = [
  { value: "SINGLE", label: "Разовое" },
  { value: "PASS", label: "Абонемент" },
  { value: "TRIAL", label: "Пробное" },
];
const MAX_TARIFFS = 12;

/** Тарифы открытой группы. Те же объекты, что в расписании: второго хранилища цен нет. */
export function ClassTariffsEditor(props: ClassGroupBlockProps) {
  const { data, onChange, isEditable, activeGroupId } = props;
  const groups = data.schedule.classSchedule.groups;
  const group = groups.find((item) => item.id === activeGroupId);
  const tariffs = group?.tariffs ?? [];
  const setTariffs = (next: ClassTariff[]) =>
    onChange(withClassGroups(data, groups.map((item) => (item.id === group?.id ? { ...item, tariffs: next } : item))));
  const patch = (id: string, change: Partial<ClassTariff>) =>
    setTariffs(tariffs.map((tariff) => (tariff.id === id ? { ...tariff, ...change } : tariff)));

  return (
    <div className="space-y-8">
      <GroupBox {...props} title="Цены группы" text="Цены задаются для каждой группы.">
        {tariffs.map((tariff, index) => {
          const free = tariffPriceNumber(tariff.price) === 0;
          const badPrice = tariff.price.trim() !== "" && tariffPriceNumber(tariff.price) === null;
          return (
            <div key={tariff.id} className="space-y-4 rounded-xl border border-border/70 p-4">
              <div className="flex items-start gap-2">
                <SingleChoice label={`Тариф ${index + 1}: вид`} options={KINDS} value={tariff.kind ?? null} disabled={!isEditable}
                  onChange={(kind) => patch(tariff.id, tariffOfKind(kind, tariff))} />
                <Button type="button" size="icon" variant="ghost" aria-label={`Удалить тариф ${index + 1}`} className="ml-auto text-destructive hover:text-destructive"
                  disabled={!isEditable || tariffs.length < 2} onClick={() => setTariffs(tariffs.filter((item) => item.id !== tariff.id))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Название" required>
                  <Input aria-label={`Тариф ${index + 1}: название`} maxLength={120} value={tariff.title} disabled={!isEditable}
                    onChange={(event) => patch(tariff.id, { title: event.target.value })} />
                </Field>
                <Field label="Цена" labelNode={renderCurrencyText(`Цена, ${BYN_SYMBOL}`, { iconSize: "mono" })} required>
                  <div className="flex items-center gap-2">
                    <Input aria-label={`Тариф ${index + 1}: цена`} inputMode="decimal" placeholder="0" value={free ? "" : tariff.price}
                      disabled={!isEditable || free} aria-invalid={badPrice}
                      onChange={(event) => patch(tariff.id, { price: event.target.value })} />
                    <Button type="button" variant={free ? "business" : "outline"} aria-pressed={free} disabled={!isEditable}
                      onClick={() => patch(tariff.id, { price: free ? "" : "0" })}>Бесплатно</Button>
                  </div>
                  {badPrice ? <p className="text-xs text-destructive">Укажите цену числом, например 25 или 25,50</p> : null}
                </Field>
              </div>
              {tariff.kind === "PASS" ? (
                <div className="flex flex-wrap gap-6">
                  <Field label="Занятий в абонементе">
                    <Stepper label={`Тариф ${index + 1}: занятий`} min={1} max={365} value={tariff.visitsCount ?? 1} disabled={!isEditable}
                      onChange={(visitsCount) => patch(tariff.id, { visitsCount })} />
                  </Field>
                  <Field label="Действует дней">
                    <Stepper label={`Тариф ${index + 1}: дней`} min={1} max={366} value={tariff.periodDays ?? 30} disabled={!isEditable}
                      onChange={(periodDays) => patch(tariff.id, { periodDays })} />
                  </Field>
                </div>
              ) : null}
            </div>
          );
        })}
        <Button type="button" variant="outline" className="w-full rounded-xl border-dashed"
          disabled={!isEditable || !group || tariffs.length >= MAX_TARIFFS} onClick={() => setTariffs([...tariffs, tariffOfKind("SINGLE")])}>
          <Plus className="mr-2 h-4 w-4" /> Добавить тариф
        </Button>
      </GroupBox>
      <WizardRichTextField
        label="Скидки и что входит в стоимость"
        helperText="Необязательно. Относится ко всем группам."
        placeholder="Материалы входят в цену, второму ребёнку скидка…"
        value={data.promotionDetails}
        onChange={(promotionDetails) => onChange({ promotionDetails })}
        disabled={!isEditable}
        minHeight={120}
      />
    </div>
  );
}
