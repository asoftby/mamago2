"use client";

import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PlaceCategoryIcon } from "@/components/place/PlaceCategoryIcon";
import type { SearchResultItem as SearchResultItemType } from "@/lib/search/types";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { ROW_COVER_CLASS } from "@/components/events/rowCover";

const TYPE_LABELS: Record<SearchResultItemType["type"], string> = {
  activity: "Событие",
  offer: "Предложение",
  place: "Место",
  route: "Маршрут",
  article: "Статья",
};

function highlightText(text: string, query: string) {
  const q = query.trim();
  if (q.length < 2) return text;
  const lower = text.toLowerCase();
  const qi = lower.indexOf(q.toLowerCase());
  if (qi < 0) return text;
  const before = text.slice(0, qi);
  const match = text.slice(qi, qi + q.length);
  const after = text.slice(qi + q.length);
  return (
    <>
      {before}
      <mark className="bg-amber-100/90 text-inherit">{match}</mark>
      {after}
    </>
  );
}

function MetaLine({ text }: { text: string }) {
  return (
    <p className="truncate text-xs text-neutral-500">
      {renderCurrencyText(normalizeUiCurrencyText(text), { iconSize: "sm" })}
    </p>
  );
}

/** Крупная карточка результата на экране «Найти»: портретная обложка, как в списках каталога. */
export function SearchResultCard({ item, onNavigate }: { item: SearchResultItemType; onNavigate: () => void }) {
  const address = ["activity", "offer", "place"].includes(item.type) ? publicAddress(item.summaryLine) : null;
  const meta = item.metaLine?.trim();

  return (
    <Link href={item.url} onClick={onNavigate} className="flex items-center gap-4 py-2 text-[#141210]">
      {item.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- динамические URL из каталога
        <img src={item.imageUrl} alt="" loading="lazy" className={`${ROW_COVER_CLASS} shrink-0 rounded-2xl object-cover`} />
      ) : (
        <span aria-hidden className={`${ROW_COVER_CLASS} shrink-0 rounded-2xl bg-[#F6F1E9]`} />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm text-[#5C544B]">{TYPE_LABELS[item.type]}</span>
        <span className="line-clamp-3 text-[17px] font-semibold leading-snug">{item.title}</span>
        {meta ? (
          <span className="text-[15px] leading-snug">
            {renderCurrencyText(normalizeUiCurrencyText(meta), { iconSize: "sm" })}
          </span>
        ) : null}
        {address ? <span className="line-clamp-2 text-sm text-[#5C544B]">{address}</span> : null}
      </span>
    </Link>
  );
}

export function SearchResultItem({
  item,
  query,
  active,
  onNavigate,
}: {
  item: SearchResultItemType;
  query: string;
  active?: boolean;
  onNavigate: () => void;
}) {
  const structured = ["activity", "offer", "place"].includes(item.type);
  const addressLine = structured ? publicAddress(item.summaryLine) || null : null;
  const detailLine = item.metaLine?.trim() || null;
  const fallbackSummary =
    !structured && item.summaryLine?.trim()
      ? item.summaryLine.trim()
      : TYPE_LABELS[item.type];

  return (
    <button
      type="button"
      onClick={onNavigate}
      className={cn(
        "flex w-full min-h-[80px] cursor-pointer items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors",
        "hover:bg-neutral-50",
        active && "bg-neutral-50",
      )}
    >
      {item.type === "place" && !item.imageUrl ? (
        <PlaceCategoryIcon category={item.placeCategory} title={item.title} />
      ) : (
      <div className={cn("relative h-14 w-14 shrink-0 overflow-hidden bg-neutral-100", item.type === "place" ? "rounded-full" : "rounded-lg")}>
        {item.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- динамические URL из каталога
          <img
            src={item.imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[10px] text-neutral-400">
            {TYPE_LABELS[item.type].slice(0, 1)}
          </div>
        )}
      </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-neutral-900">
          {highlightText(item.title, query)}
        </p>
        {structured ? (
          <>
            {addressLine ? (
              <p className="truncate text-xs leading-snug text-muted-foreground">{addressLine}</p>
            ) : null}
            {detailLine ? <MetaLine text={detailLine} /> : null}
          </>
        ) : (
          <>
            <p className="line-clamp-2 text-xs text-muted-foreground">{fallbackSummary}</p>
            {detailLine ? <MetaLine text={detailLine} /> : null}
          </>
        )}
      </div>
    </button>
  );
}
