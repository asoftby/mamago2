"use client";

import Image from "next/image";
import { money } from "../lib/money";
import { useState, type ReactNode } from "react";
import { ChevronRightIcon, StarIcon } from "@/components/icons/solar";
import type { BirthdayCatalogItem } from "../lib/realCatalog";
import type { AddonSelection } from "../lib/packageAddons";
import { OfferFacts, OfferSheet, includedTitles, offerTotalLabel, ratingText, type OfferView } from "./OfferSheet";

const ROW = "flex min-h-11 w-full items-center gap-2 border-t border-[#EFE9DF] text-left text-sm font-medium text-[#141210]";
const NO_ADDONS: readonly AddonSelection[] = [];

export function PartyOfferCard({
  offer, selected, onToggle, type, badge, free, selections = NO_ADDONS, onSelections = () => {}, priceText, children,
}: {
  offer: BirthdayCatalogItem; selected: boolean; type: "base" | "addon";
  /** Без него карточка показывает уже выбранное: всё о предложении и «Подробнее». */
  onToggle?: () => void;
  /** Цена из черновика заявки вместо каталожной. */
  priceText?: string | null;
  children?: ReactNode;
  badge?: string; free?: string;
  /** Выбранные дополнения пакета; есть только у основы. */
  selections?: readonly AddonSelection[];
  onSelections?: (selections: AddonSelection[]) => void;
}) {
  const [view, setView] = useState<OfferView | null>(null);
  const included = includedTitles(offer);
  const summary = !onToggle;
  const actionLabel = summary ? "Готово" : selected ? "Выбрано" : type === "base" ? "Выбрать" : "Добавить";
  // null: сумма уже показана рядом, в карточке не повторяем.
  const price = priceText === null ? null : money(priceText ?? offerTotalLabel(offer, selections));
  const hasPlan = Boolean(offer.program?.length || offer.packageAddons?.length);
  return (
    <article data-party-offer-id={offer.id} className={"flex flex-col overflow-hidden rounded-[24px] border-2 bg-white " +
      (selected && !summary ? "border-primary" : "border-[#EFE9DF]")}>
      <button type="button" onClick={() => setView("offer")} aria-label={"Подробнее: " + offer.title}
        className="relative block aspect-[16/10] w-full bg-[#F6F1E9]">
        {offer.coverImage ? (
          <Image src={offer.coverImage} alt="" fill sizes="(max-width: 768px) 100vw, 380px"
            className="object-cover" unoptimized />
        ) : (
          <span className="flex h-full items-center justify-center text-sm text-[#6F675F]">Фото не добавлено</span>
        )}
        {badge && <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-semibold">{badge}</span>}
        {offer.rating && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold tabular-nums"
            aria-label={`Рейтинг площадки ${offer.rating.value.toFixed(1)}, отзывов: ${offer.rating.count}`}>
            <StarIcon aria-hidden className="size-3.5 text-[#E0A100]" />{ratingText(offer.rating)}
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <button type="button" onClick={() => setView("offer")} className="text-left">
          <h3 className="m-0 line-clamp-2 t-card text-[#141210]">{offer.title}</h3>
          <p className="m-0 mt-1 text-sm text-[#6F675F]">
            {[offer.businessName === offer.placeTitle ? null : offer.businessName, offer.placeTitle, offer.address].filter(Boolean).join(" · ")}
          </p>
        </button>
        {free && <p className="m-0 text-sm font-medium text-[#141210]">{free}</p>}
        {included.length > 0 && (
          <ul aria-label="Что входит" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {(summary ? included : included.slice(0, 4)).map((title, index) => (
              <li key={index} className="rounded-full bg-[#F6F1E9] px-3 py-1 text-xs text-[#141210]">{title}</li>
            ))}
          </ul>
        )}
        {offer.description && <p className={(summary ? "" : "line-clamp-2 ") + "m-0 text-sm leading-6 text-[#5C544B]"}>{offer.description}</p>}
        {summary && <div><OfferFacts offer={offer} /></div>}
        <div className="mt-auto">
          {hasPlan && (
            <button type="button" onClick={() => setView("plan")} className={ROW}>
              <span className="flex-1">{offer.packageAddons?.length ? "Сценарий и допы" : "Сценарий"}</span>
              <ChevronRightIcon aria-hidden className="size-4 text-[#6F675F]" />
            </button>
          )}
          {offer.rating && (
            <button type="button" onClick={() => setView("reviews")} className={ROW}>
              <span className="flex-1">Отзывы</span>
              <ChevronRightIcon aria-hidden className="size-4 text-[#6F675F]" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="font-bold tabular-nums text-[#141210]">{price}</span>
          {summary ? (
            <button type="button" onClick={() => setView("offer")} className="h-11 rounded-full bg-[#F6F1E9] px-5 text-sm font-semibold text-[#141210]">
              Подробнее
            </button>
          ) : (
            <button type="button" onClick={onToggle} aria-pressed={selected}
              className={"h-11 rounded-full px-5 text-sm font-semibold text-white " + (selected ? "bg-[#141210]" : "bg-primary")}>
              {actionLabel}
            </button>
          )}
        </div>
        {children}
      </div>
      {view && (
        <OfferSheet offer={offer} view={view} onView={setView} selections={selections} onSelections={onSelections}
          actionLabel={actionLabel} onAction={() => { if (!selected) onToggle?.(); }} />
      )}
    </article>
  );
}
