"use client";

import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { Check } from "@/components/icons/solar";
import { ClassTariffRow } from "@/components/offers/class-card/ClassGroups";
import type { ClassCardGroup } from "@/lib/offers/classCard";
import { formatClassAges } from "@/lib/offers/classDisplay";
import { cn } from "@/lib/utils";

/** Выбор группы и её тарифы: всё, чтобы решить прямо в публикации. */
export function CollectionClassGroups({ groups, groupId, onChange }: {
  groups: ClassCardGroup[];
  groupId: string;
  onChange: (id: string) => void;
}) {
  const group = groups.find((item) => item.id === groupId);
  return (
    <div className="flex flex-col gap-3">
      {groups.length > 1 ? <p className="!m-0 text-base font-semibold">Выберите группу</p> : null}
      <div className="flex flex-col gap-2" role="group" aria-label="Группа">
        {groups.map((item) => {
          const active = item.id === groupId;
          return (
            <button key={item.id} type="button" aria-pressed={active} onClick={() => onChange(item.id)}
              className={cn("flex w-full items-center gap-3 rounded-2xl border-2 bg-[#F6F1E9] px-4 py-3 text-left",
                active ? "border-[#E86A3A]" : "border-transparent")}>
              <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-full",
                active ? "bg-[#E86A3A] text-white" : "bg-white")}>
                {active ? <Check className="size-4" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{item.ageGroups.length ? formatClassAges(item.ageGroups) : item.title}</span>
                <span className="block text-sm text-[#6F675F]">{item.schedule || item.title}</span>
              </span>
              {item.priceFrom ? <span className="shrink-0 text-base font-semibold">{renderCurrencyText(item.priceFrom)}</span> : null}
            </button>
          );
        })}
      </div>
      {group && group.tariffs.length > 0 ? (
        <ul className="!m-0 !list-none space-y-2 !p-0">
          {group.tariffs.map((tariff) => <ClassTariffRow key={tariff.id} {...tariff} />)}
        </ul>
      ) : null}
    </div>
  );
}
