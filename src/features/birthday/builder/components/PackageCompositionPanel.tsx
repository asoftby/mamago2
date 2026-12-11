"use client";

import { Button } from "@/components/ui/button";
import type { BirthdayCatalogItem } from "../lib/realCatalog";
import { catalogPriceLabel } from "../lib/catalogSelection";
import type { PartyReviewDraft } from "../lib/partySubmitFlow";
import { packageComponentRuleLabel } from "../lib/partyPriceView";

type PackageItem = PartyReviewDraft["items"][number];

type Props = {
  items: PackageItem[];
  hasChanges: boolean;
  originalPrice: string | null | undefined;
  /** The package price is a starting price, so the original reads "от". */
  originalIsFrom: boolean;
  /** Without a known package price a fixed credit cannot apply: the server asks for a quote. */
  priceKnown: boolean;
  /** Package price after the saved changes, from the server draft estimate. */
  currentPriceLabel: string | null;
  disabled: boolean;
  busy: boolean;
  replacementTarget: PackageItem | undefined;
  replacementChoices: BirthdayCatalogItem[];
  replacementOfferId: string;
  onReplacementOfferChange: (offerId: string) => void;
  onStartReplacement: (itemId: string) => void;
  onCancelReplacement: () => void;
  onChange: (itemId: string, replacementOfferId?: string, undo?: true) => void;
};

/**
 * What the package includes and how the parent may change it, by the rules the
 * business set. Only changes the server supports today are offered: removing a
 * component, replacing it with another organiser's service, or asking for a
 * price. Own-business variants, add-ons and timing come with the server contract.
 */
export function PackageCompositionPanel({
  items, hasChanges, originalPrice, originalIsFrom, priceKnown, currentPriceLabel, disabled, busy, replacementTarget,
  replacementChoices, replacementOfferId, onReplacementOfferChange, onStartReplacement,
  onCancelReplacement, onChange,
}: Props) {
  if (items.length === 0) return null;
  return <section className="space-y-3" aria-label="Состав пакета">
    <h3 className="font-semibold">Состав пакета</h3>
    {hasChanges && originalPrice != null && <p className="text-sm text-muted-foreground">
      Исходная цена пакета: {originalIsFrom ? "от " : ""}{originalPrice} BYN
      {currentPriceLabel && <> · с изменениями: {currentPriceLabel.charAt(0).toLowerCase() + currentPriceLabel.slice(1)}</>}
    </p>}
    <ul className="space-y-3">
      {items.map(item => {
        const policy = item.packageComponentSnapshot?.removalPolicy;
        const changed = item.packageComponentChange;
        const quote = !policy || policy === "REMOVABLE_QUOTE_REQUIRED" ||
          (policy === "REMOVABLE_FIXED_CREDIT" && !priceKnown);
        return <li key={item.id} className="space-y-2 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="min-w-0 break-words font-medium">{item.packageComponentSnapshot?.title ?? item.category}</p>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-700">
              {packageComponentRuleLabel(quote ? "REMOVABLE_QUOTE_REQUIRED" : policy)}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{changed
            ? changed.requiresQuote ? "Изменение требует согласования стоимости" : "Исключение сохранено в черновике"
            : policy === "REQUIRED" ? "Обязательный компонент пакета"
              : quote ? "Входит в пакет. Изменение требует согласования стоимости"
                : policy === "REMOVABLE_NO_REFUND" ? "Входит в пакет. При удалении цена сохранится"
                  : "Входит в пакет. Уменьшение: " + item.packageComponentSnapshot?.removalCreditByn + " BYN"}</p>
          {changed ? <Button type="button" variant="ghost" disabled={disabled}
            onClick={() => onChange(item.id, undefined, true)}>Вернуть компонент</Button>
            : policy !== "REQUIRED" && <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={disabled}
                onClick={() => onChange(item.id)}>{quote ? "Сохранить запрос" : "Убрать"}</Button>
              <Button type="button" variant="ghost" disabled={disabled}
                onClick={() => onStartReplacement(item.id)}>Заменить</Button>
            </div>}
        </li>;
      })}
    </ul>
    {replacementTarget && <div className="grid min-w-0 grid-cols-1 gap-2">
      <label className="grid min-w-0 grid-cols-1 gap-2">
        Услуга другого исполнителя
        <select className="w-full min-w-0 rounded-md border border-border bg-background p-2 text-base"
          value={replacementOfferId} onChange={event => onReplacementOfferChange(event.target.value)}>
          <option value="">Выберите услугу</option>
          {replacementChoices.map(offer => <option key={offer.id} value={offer.id}>{offer.title} · {catalogPriceLabel(offer)}</option>)}
        </select>
      </label>
      {replacementChoices.length === 0 && <p className="text-sm text-muted-foreground">
        Подходящих услуг других исполнителей пока нет.
      </p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!replacementOfferId || busy}
          onClick={() => onChange(replacementTarget.id, replacementOfferId)}>Сохранить замену</Button>
        <Button type="button" variant="ghost" onClick={onCancelReplacement}>Отмена</Button>
      </div>
    </div>}
  </section>;
}
