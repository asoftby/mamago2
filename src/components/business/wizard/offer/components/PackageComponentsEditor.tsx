"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PackageComponentFormRow, PartyCategory } from "../types";
import { PACKAGE_ADDON_MAX_QUANTITY, PACKAGE_ADDON_MAX_DURATION_MINUTES } from "@/lib/birthday/packageAddonConfiguration";
import { moneyFieldError } from "@/lib/money/parseMoney";
import { PARTY_FREE_ADDON_PRICE, isFreeAddonPrice, isPartyStrictMoneyEnabled } from "@/lib/offers/partyOfferMoney";

function MoneyError({ id, error }: { id: string; error: string | null }) {
  return error ? <p id={id} role="alert" className="text-sm text-destructive">{error}</p> : null;
}

const categories: Array<[PartyCategory, string]> = [
  ["VENUE", "Площадка"], ["ANIMATOR", "Аниматор"], ["CAKE", "Торт"], ["DECOR", "Декор"],
  ["SHOW", "Шоу"], ["FOOD", "Еда"], ["PHOTO", "Фотограф"], ["MASTER_CLASS", "Мастер-класс"],
  ["PROGRAM", "Программа"], ["OTHER", "Другое"],
];
const policies: Array<[NonNullable<PackageComponentFormRow["removalPolicy"]>, string, string]> = [
  ["REQUIRED", "Обязательный компонент", "Родитель не может убрать услугу."],
  ["REMOVABLE_NO_REFUND", "Можно убрать без уменьшения цены", "Цена пакета останется прежней."],
  ["REMOVABLE_FIXED_CREDIT", "Можно убрать с фиксированным уменьшением", "Укажите сумму в BYN. Нужна точная цена пакета, покрывающая все уменьшения."],
  ["REMOVABLE_QUOTE_REQUIRED", "Изменение требует согласования", "Родитель сохраняет запрос, новая цена требует вашего предложения и принятия родителем."],
];

export function PackageComponentsEditor({ rows, disabled, onChange }: {
  rows: PackageComponentFormRow[]; disabled: boolean; onChange: (rows: PackageComponentFormRow[]) => void;
}) {
  const strict = isPartyStrictMoneyEnabled();
  const update = (index: number, patch: Partial<PackageComponentFormRow>) =>
    onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <section className="min-w-0 space-y-3" aria-label="Компоненты пакета">
    <h3 className="font-semibold">Состав и правила пакета</h3>
    <p className="text-sm text-muted-foreground">Для каждого компонента укажите условия изменения. Правила опубликованного пакета проходят модерацию. Старые заказы сохраняют свои условия.</p>
    {rows.map((row, index) => <fieldset key={row.id ?? index} disabled={disabled} className="min-w-0 space-y-3 rounded-md border border-border p-3">
      <legend className="px-1 text-sm">Компонент {index + 1}</legend>
      <label className="grid min-w-0 gap-1 text-sm">Название
        <Input value={row.title} maxLength={200} onChange={event => update(index, { title: event.target.value })} className="text-base" />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">Услуга
        <select value={row.category} onChange={event => update(index, { category: event.target.value as PartyCategory })}
          className="w-full min-w-0 rounded-md border bg-background p-2 text-base">
          {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">Тип услуги
        <select value={row.isOptional ? "addon" : "included"} onChange={event => update(index, event.target.value === "addon"
          ? { isOptional: true, removalPolicy: null, removalCreditByn: null,
              addon: { priceDeltaByn: null, durationMinutes: null, maxQuantity: 1 } }
          : { isOptional: undefined, addon: undefined, removalPolicy: "REQUIRED", removalCreditByn: null })}
          className="w-full min-w-0 rounded-md border bg-background p-2 text-base">
          <option value="included">Входит в пакет</option>
          <option value="addon">Дополнение по выбору родителя</option>
        </select>
      </label>
      {row.isOptional ? row.addon ? <>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isFreeAddonPrice(row.addon.priceDeltaByn)}
            onChange={event => update(index, { addon: { ...row.addon!, priceDeltaByn: event.target.checked ? PARTY_FREE_ADDON_PRICE : null } })} />
          Бесплатно
        </label>
        {!isFreeAddonPrice(row.addon.priceDeltaByn) && (() => {
          const error = strict ? moneyFieldError(row.addon.priceDeltaByn) : null;
          return <label className="grid gap-1 text-sm">Цена за единицу, BYN
            <Input inputMode="decimal" value={row.addon.priceDeltaByn ?? ""} aria-invalid={error ? true : undefined}
              aria-describedby={error ? `addon-price-${index}-error` : undefined}
              placeholder="По запросу" onChange={event => update(index, { addon: { ...row.addon!, priceDeltaByn: event.target.value || null } })} className="text-base" />
            <MoneyError id={`addon-price-${index}-error`} error={error} />
          </label>;
        })()}
        <label className="grid gap-1 text-sm">Максимальное количество
          <Input type="number" min="1" max={PACKAGE_ADDON_MAX_QUANTITY} step="1" inputMode="numeric" value={row.addon.maxQuantity || ""}
            onChange={event => update(index, { addon: { ...row.addon!, maxQuantity: Number(event.target.value) } })} className="text-base" />
        </label>
        <label className="grid gap-1 text-sm">Дополнительное время за единицу, мин
          <Input type="number" min="0" max={PACKAGE_ADDON_MAX_DURATION_MINUTES} step="1" inputMode="numeric" value={row.addon.durationMinutes ?? ""}
            placeholder="Не задано" onChange={event => update(index, { addon: { ...row.addon!, durationMinutes: event.target.value ? Number(event.target.value) : null } })} className="text-base" />
        </label>
      </> : <>
        <p className="text-sm text-muted-foreground">Историческое дополнение: недоступно для выбора, пока не заданы условия.</p>
        <Button type="button" variant="outline" onClick={() => update(index, {
          removalPolicy: null, removalCreditByn: null,
          addon: { priceDeltaByn: null, durationMinutes: null, maxQuantity: 1 },
        })}>Настроить дополнение</Button>
      </> : <>
      <label className="grid min-w-0 gap-1 text-sm">Правило изменения
        <select value={row.removalPolicy ?? ""} onChange={event => update(index, {
          removalPolicy: event.target.value as PackageComponentFormRow["removalPolicy"] || null, removalCreditByn: null,
        })} className="w-full min-w-0 rounded-md border bg-background p-2 text-base">
          <option value="">Правило не задано — требуется согласование</option>
          {policies.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <p className="text-sm text-muted-foreground">{policies.find(([key]) => key === row.removalPolicy)?.[2] ?? "Автоматическое уменьшение стоимости недоступно."}</p>
      {row.removalPolicy === "REMOVABLE_FIXED_CREDIT" && (() => {
        const error = strict ? moneyFieldError(row.removalCreditByn) : null;
        return <label className="grid gap-1 text-sm">Уменьшение в BYN
          <Input inputMode="decimal" value={row.removalCreditByn ?? ""} aria-invalid={error ? true : undefined}
            aria-describedby={error ? `removal-credit-${index}-error` : undefined}
            onChange={event => update(index, { removalCreditByn: event.target.value || null })} className="text-base" />
          <MoneyError id={`removal-credit-${index}-error`} error={error} />
        </label>;
      })()}
      </>}
      <Button type="button" variant="ghost" onClick={() => onChange(rows.filter((_, i) => i !== index))}>Удалить из пакета</Button>
    </fieldset>)}
    <Button type="button" variant="outline" disabled={disabled || rows.length >= 30} className="h-auto min-h-9 max-w-full whitespace-normal"
      onClick={() => onChange([...rows, { title: "", category: "OTHER", removalPolicy: "REQUIRED", removalCreditByn: null }])}>Добавить компонент</Button>
  </section>;
}
