"use client";

import { useState } from "react";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { LABEL } from "@/components/activity/sheetUi";
import { classTariffChoices } from "@/lib/offers/classCard";

type Tariff = { id: string; label: string; price: string; freeTrial: boolean };

function Option({ name, checked, onSelect, title, price }: {
  name: string; checked: boolean; onSelect: () => void; title: string; price?: string;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-[#F6F1E9] px-4 py-3 text-[16px] has-[:checked]:bg-[#FFE8DC] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#EF8759]">
      <input type="radio" className="size-5 shrink-0 accent-[#EF8759]" name={name} checked={checked} onChange={onSelect} />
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
          <legend className={LABEL}>С чего начнёте</legend>
          <Option name="class-start" checked={value === trial.id} title="Прийти на бесплатное пробное" price={trial.price}
            onSelect={() => { setSkipTrial(false); onChange(trial.id); }} />
          <Option name="class-start" checked={value !== trial.id && showPaid} title="Сразу записаться на занятия"
            onSelect={() => { setSkipTrial(true); onChange(paid.length === 1 ? paid[0].id : ""); }} />
        </fieldset>
      ) : null}
      {showPaid && (!trial || paid.length > 0) ? (
        <fieldset className="space-y-2">
          <legend className={LABEL}>Тариф</legend>
          {paid.map((tariff) => (
            <Option key={tariff.id} name="class-tariff" checked={value === tariff.id} title={tariff.label} price={tariff.price}
              onSelect={() => onChange(tariff.id)} />
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
