"use client";

import { useState } from "react";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { classTariffChoices } from "@/lib/offers/classCard";

type Tariff = { id: string; label: string; price: string; freeTrial: boolean };

function Option({ name, checked, onSelect, title, price }: {
  name: string; checked: boolean; onSelect: () => void; title: string; price?: string;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
      <input type="radio" name={name} checked={checked} onChange={onSelect} />
      <span className="min-w-0 flex-1 break-words">{title}</span>
      {price ? <span className="shrink-0 font-semibold">{renderCurrencyText(price)}</span> : null}
    </label>
  );
}

/** Есть бесплатное пробное — сначала выбор «прийти бесплатно» или «сразу записаться», затем тариф. */
export function ClassTariffChoice({ tariffs, value, onChange }: {
  tariffs: readonly Tariff[]; value: string; onChange: (id: string) => void;
}) {
  const { trial, paid } = classTariffChoices(tariffs);
  const [skipTrial, setSkipTrial] = useState(false);
  if (tariffs.length === 0) return null;
  const paidSelected = paid.some((tariff) => tariff.id === value);
  const showPaid = !trial || skipTrial || paidSelected;
  return (
    <div className="space-y-4">
      {trial ? (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">С чего начнёте</legend>
          <Option name="class-start" checked={value === trial.id} title="Прийти на бесплатное пробное" price={trial.price}
            onSelect={() => { setSkipTrial(false); onChange(trial.id); }} />
          <Option name="class-start" checked={value !== trial.id && showPaid} title="Сразу записаться на занятия"
            onSelect={() => { setSkipTrial(true); onChange(paid.length === 1 ? paid[0].id : ""); }} />
        </fieldset>
      ) : null}
      {showPaid && (!trial || paid.length > 0) ? (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Тариф</legend>
          {paid.map((tariff) => (
            <Option key={tariff.id} name="class-tariff" checked={value === tariff.id} title={tariff.label} price={tariff.price}
              onSelect={() => onChange(tariff.id)} />
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
