"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EventCard } from "@/components/events";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { OfferBody } from "@/components/article/collection/CollectionOfferCard";
import { OfferDisclosure } from "@/components/article/collection/OfferDisclosure";
import { LEAD_RETURN_PARAM } from "@/lib/article/collectionLeadForm";
import type { ResolvedOfferEmbedCard } from "@/lib/article/articleMvpRenderData";
import type {
  ArticlePlaceAfishaItem,
  ArticlePlaceListItem,
  ResolvedPlaceEmbedCard,
} from "@/lib/place/articlePlaceEmbedData";

type TabId = keyof ResolvedPlaceEmbedCard["tabs"];

const TAB_LABELS: Record<TabId, string> = {
  afisha: "Афиша",
  visit: "Посещение",
  party: "Праздник",
  promo: "Специальные",
};

const PREVIEW_ROWS = 3;

function afishaMetaLabel(item: ArticlePlaceAfishaItem): string | undefined {
  const date = item.day && item.month ? `${item.day} ${item.month}` : null;
  return [date, item.meta].filter(Boolean).join(" · ") || undefined;
}

function AfishaRail({ items }: { items: ArticlePlaceAfishaItem[] }) {
  return (
    <div className="flex gap-4 overflow-x-auto pb-4 pt-2">
      {items.map((item) => (
        <div key={item.id} className="w-[152px] shrink-0 sm:w-[176px]">
          <EventCard
            id={item.id}
            title={item.title}
            href={item.href}
            imageUrl={item.imageUrl}
            categoryLabel={item.categoryLabel ?? undefined}
            metaLabel={afishaMetaLabel(item)}
            priceLabel={item.priceLabel ?? undefined}
            coverRatio="1/1"
          />
        </div>
      ))}
    </div>
  );
}

const price = (label: string) => renderCurrencyText(normalizeUiCurrencyText(label), { iconSize: "sm" });

/** Строка предложения; подробности загружаются только когда её открыли. */
function OfferRow({ item }: { item: ArticlePlaceListItem }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<ResolvedOfferEmbedCard | null>(null);
  const [failed, setFailed] = useState(false);

  const load = () => {
    if (card) return;
    setFailed(false);
    void fetch(`/api/public/offers/${encodeURIComponent(item.id)}/embed-card`)
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setCard(await response.json() as ResolvedOfferEmbedCard);
      })
      .catch(() => setFailed(true));
  };
  const toggle = () => {
    if (!open) load();
    setOpen(!open);
  };
  // Возврат после входа: строка с сохранённой заявкой раскрывается сама.
  useEffect(() => {
    if (new URL(window.location.href).searchParams.get(LEAD_RETURN_PARAM) !== item.id) return;
    setOpen(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- только при первом показе
  }, []);

  return (
    <OfferDisclosure title={item.title} tag={item.tag} imageUrl={item.imageUrl} open={open} onToggle={toggle}
      meta={item.priceLabel ? price(item.priceLabel) : item.meta}>
      {card ? <OfferBody card={card} /> : (
        <p className="!m-0 pt-3 text-sm text-[#6F675F]">
          {failed ? <Link href={item.href} className="font-semibold !text-[#141210]">Открыть предложение</Link> : "Загружаем…"}
        </p>
      )}
    </OfferDisclosure>
  );
}

/** Предложения места под его карточкой в публикации. */
export function ArticlePlaceOffers({ tabs }: { tabs: ResolvedPlaceEmbedCard["tabs"] }) {
  const availableTabs = (Object.keys(tabs) as TabId[]).filter((id) => tabs[id].length > 0);
  const [activeTab, setActiveTab] = useState<TabId>(availableTabs[0] ?? "afisha");
  const [expanded, setExpanded] = useState(false);
  const activeItems = tabs[activeTab];
  // Возврат после входа: открываем вкладку с предложением, по которому заполняли заявку.
  useEffect(() => {
    const id = new URL(window.location.href).searchParams.get(LEAD_RETURN_PARAM);
    const tab = (["visit", "party", "promo"] as const).find((key) => tabs[key].some((item) => item.id === id));
    if (!tab) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- одноразовое открытие по маркеру возврата
    setActiveTab(tab);
    setExpanded(true);
  }, [tabs]);
  if (availableTabs.length === 0) return null;

  return (
    <div className="not-prose -mt-4 mb-8 rounded-2xl bg-[#F6F1E9] px-4 pb-1 pt-3 font-sans text-[#141210] [&_a]:!no-underline [&_img]:!m-0 [&_p]:!m-0">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {availableTabs.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => { setActiveTab(id); setExpanded(false); }}
            className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold ${activeTab === id ? "bg-[#141210] text-white" : "bg-white text-[#141210]"}`}
          >
            {TAB_LABELS[id]} · {tabs[id].length}
          </button>
        ))}
      </div>
      {activeTab === "afisha" ? (
        <AfishaRail items={activeItems as ArticlePlaceAfishaItem[]} />
      ) : (
        <>
          <div className="-mx-2 mt-1 flex flex-col gap-1 pb-2">
            {(activeItems as ArticlePlaceListItem[]).slice(0, expanded ? undefined : PREVIEW_ROWS).map((item) => <OfferRow key={`${activeTab}-${item.id}`} item={item} />)}
          </div>
          {!expanded && activeItems.length > PREVIEW_ROWS ? (
            <button type="button" onClick={() => setExpanded(true)} className="mb-3 h-11 w-full rounded-full bg-white text-sm font-semibold">
              Показать все: {activeItems.length}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
