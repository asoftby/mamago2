"use client";

import { Plus, Trash2 } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { BYN_SYMBOL } from "@/lib/formatters/format-price";
import { tariffPriceNumber } from "@/lib/offers/classDisplay";
import type { ClassTariffKind } from "@/lib/offers/offerClassSchedule";
import { tariffOfKind, type ClassTariff } from "../classOfferForm";
import { Field, SingleChoice, Stepper } from "./class/fields";

const KINDS: ReadonlyArray<{ value: ClassTariffKind; label: string }> = [
  { value: "SINGLE", label: "Разовое" },
  { value: "PASS", label: "Абонемент" },
  { value: "TRIAL", label: "Пробное" },
];
const MAX_TARIFFS = 12;

/** Тарифы одной группы. Те же объекты, что в расписании: второго хранилища цен нет. */
export function ClassTariffsEditor({ tariffs, onChange: setTariffs, isEditable }: {
  tariffs: ClassTariff[];
  onChange: (tariffs: ClassTariff[]) => void;
  isEditable: boolean;
}) {
  const patch = (id: string, change: Partial<ClassTariff>) =>
    setTariffs(tariffs.map((tariff) => (tariff.id === id ? { ...tariff, ...change } : tariff)));
  // Обычный случай — одна разовая цена: показываем только поле цены.
  const simple = tariffs.length === 1 && tariffs[0].kind === "SINGLE" && tariffs[0].title === tariffOfKind("SINGLE").title;

  const priceField = (tariff: ClassTariff, index: number, label: string) => {
    const free = tariffPriceNumber(tariff.price) === 0;
    const badPrice = tariff.price.trim() !== "" && tariffPriceNumber(tariff.price) === null;
    return (
      <Field label={label} labelNode={renderCurrencyText(`${label}, ${BYN_SYMBOL}`, { iconSize: "mono" })} required>
        <div className="flex items-center gap-2">
          <Input aria-label={`Тариф ${index + 1}: цена`} inputMode="decimal" placeholder="0" value={free ? "" : tariff.price}
            disabled={!isEditable || free} aria-invalid={badPrice}
            onChange={(event) => patch(tariff.id, { price: event.target.value })} />
          <Button type="button" variant="outline" aria-pressed={free} disabled={!isEditable}
            className={free ? "border-emerald-600 bg-emerald-200 hover:bg-emerald-200" : "border-transparent bg-emerald-100 hover:bg-emerald-200"}
            onClick={() => patch(tariff.id, { price: free ? "" : "0" })}>Бесплатно</Button>
        </div>
        {badPrice ? <p className="text-xs text-destructive">Укажите цену числом, например 25 или 25,50</p> : null}
      </Field>
    );
  };

  if (simple) {
    return (
      <div className="space-y-2">
        {priceField(tariffs[0], 0, "Разовое занятие")}
        <Button type="button" variant="link" className="h-auto min-h-11 px-0" disabled={!isEditable}
          onClick={() => setTariffs([...tariffs, tariffOfKind("PASS")])}>
          <Plus className="mr-1 h-4 w-4" /> Абонемент или пробное
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
        {tariffs.map((tariff, index) => {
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
                {priceField(tariff, index, "Цена")}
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
          disabled={!isEditable || tariffs.length >= MAX_TARIFFS} onClick={() => setTariffs([...tariffs, tariffOfKind("SINGLE")])}>
          <Plus className="mr-2 h-4 w-4" /> Добавить тариф
        </Button>
    </div>
  );
}
