"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ChevronLeftIcon, StarIcon } from "@/components/icons/solar";
import { money } from "../lib/money";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import type { BirthdayCatalogItem, PartyCategoryKey } from "../lib/realCatalog";
import { catalogPriceLabel } from "../lib/catalogSelection";
import { addonPriceLabel, setAddonQuantity, type AddonSelection } from "../lib/packageAddons";

export type OfferView = "offer" | "plan" | "reviews";

export const CATEGORY_LABELS: Record<PartyCategoryKey, string> = {
  VENUE: "площадка", ANIMATOR: "аниматор", SHOW: "шоу", MASTER_CLASS: "мастер-класс",
  CAKE: "торт", FOOD: "еда", DECOR: "декор", PHOTO: "фото", PROGRAM: "программа", OTHER: "услуги",
};

export const includedTitles = (offer: BirthdayCatalogItem): string[] => offer.includedTitles?.length
  ? offer.includedTitles : offer.includedCategories.map((category) => CATEGORY_LABELS[category]);

export const ratingText = (rating: NonNullable<BirthdayCatalogItem["rating"]>) =>
  `${rating.value.toFixed(1).replace(".", ",")} · ${rating.count}`;

const range = (from: number | null, to: number | null) =>
  from != null && to != null ? `${from}–${to}` : from != null ? `от ${from}` : to != null ? `до ${to}` : null;

/** Особенности предложения: общий список для карточки и окна. */
export function offerFacts(offer: BirthdayCatalogItem): [string, string][] {
  const children = range(offer.minChildren, offer.maxChildren);
  const months = (value: number | null) => (value == null ? null : Math.floor(value / 12));
  const ages = range(months(offer.ageMinMonths), months(offer.ageMaxMonths));
  const location = offer.locationType === "ON_SITE" ? "На площадке исполнителя"
    : offer.locationType === "OFF_SITE" ? "С выездом" : offer.locationType === "BOTH" ? "На площадке или с выездом" : null;
  return [
    children ? ["Детей", children] : null,
    ages ? ["Возраст", ages + " лет"] : null,
    location ? ["Где проходит", location] : null,
    offer.prepaymentTerms ? ["Предоплата", offer.prepaymentTerms] : null,
    offer.cancellationTerms ? ["Отмена", offer.cancellationTerms] : null,
  ].filter((row): row is [string, string] => row !== null);
}

export function OfferFacts({ offer }: { offer: BirthdayCatalogItem }) {
  return offerFacts(offer).map(([label, value]) => (
    <p key={label} className="m-0 border-t border-[#ECE6DD] py-2 text-[15px]">
      <span className="block text-[13px] text-[#6F675F]">{label}</span>{value}
    </p>
  ));
}

/** Время пункта программы показывается отдельной колонкой, только если бизнес его написал. */
export function parseProgramStep(line: string): { time: string | null; text: string } {
  const match = /^(\d{1,2})[:.](\d{2})\s*[—–-]?\s*(.+)$/.exec(line.trim());
  return match ? { time: `${match[1]}:${match[2]}`, text: match[3] } : { time: null, text: line.trim() };
}

/** Цена пакета с выбранными дополнениями; неизвестная цена не считается нулём. */
export function offerTotalLabel(offer: BirthdayCatalogItem, selections: readonly AddonSelection[]): string {
  let extra = 0;
  let onRequest = false;
  for (const { addonId, quantity } of selections) {
    const price = offer.packageAddons?.find((addon) => addon.id === addonId)?.priceDeltaByn;
    if (price === null) onRequest = true;
    else if (price !== undefined) extra += Number(price) * quantity;
  }
  const base = catalogPriceLabel({ ...offer, priceFrom: offer.priceFrom == null ? null : offer.priceFrom + extra });
  return onRequest ? `${base} + по запросу` : base;
}

type Review = { id: string; author: string; rating: number; text: string; date: string; reply?: string | null };

/** Отзывы запрашиваются только при открытом окне, список праздников их не грузит. */
function usePlaceReviews(placeId: string) {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/places/${encodeURIComponent(placeId)}/reviews`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { reviews?: Review[] } | null) => setReviews(body?.reviews ?? []))
      .catch(() => { if (!controller.signal.aborted) setReviews([]); });
    return () => controller.abort();
  }, [placeId]);
  return reviews;
}

function ReviewItem({ review }: { review: Review }) {
  return (
    <>
      <p className="m-0 flex justify-between gap-3 text-sm">
        <b>{review.author}</b>
        <span className="shrink-0 text-[#6F675F]">
          {new Date(review.date).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}
        </span>
      </p>
      <p className="m-0 my-1 text-sm text-[#A84A22]" aria-label={`Оценка ${review.rating} из 5`}>
        {"★".repeat(review.rating)}{"☆".repeat(Math.max(0, 5 - review.rating))}
      </p>
    </>
  );
}

function Program({ steps }: { steps: string[] }) {
  return (
    <ol className="m-0 list-none p-0">
      {steps.map((line, index) => {
        const { time, text } = parseProgramStep(line);
        return (
          <li key={index} className="flex gap-3 text-base leading-[22px]">
            {time && <span className="w-12 shrink-0 text-[#6F675F] tabular-nums">{time}</span>}
            <span aria-hidden className="relative w-3 shrink-0">
              {index < steps.length - 1 && <span className="absolute -bottom-[11px] left-[5px] top-[11px] w-0.5 bg-[#ECE6DD]" />}
              <span className="absolute left-0 top-[5px] size-3 rounded-full bg-primary" />
            </span>
            <span className="min-w-0 flex-1 pb-[18px]">{text}</span>
          </li>
        );
      })}
    </ol>
  );
}

const Heading = ({ children }: { children: string }) => <h3 className="m-0 mb-2 mt-6 text-[17px] font-semibold">{children}</h3>;
const ROUND = "flex size-11 items-center justify-center rounded-full bg-[#F6F1E9] text-xl disabled:opacity-40";

type Props = {
  offer: BirthdayCatalogItem;
  view: OfferView;
  onView: (view: OfferView | null) => void;
  selections: readonly AddonSelection[];
  onSelections: (selections: AddonSelection[]) => void;
  actionLabel: string;
  onAction: () => void;
};

/** Окно предложения: страница праздника, «Сценарий и допы» и отзывы — одна модалка. */
export function OfferSheet({ offer, view, onView, selections, onSelections, actionLabel, onAction }: Props) {
  const reviews = usePlaceReviews(offer.placeId);
  const included = includedTitles(offer);
  const program = offer.program ?? [];
  const addons = offer.packageAddons ?? [];
  const title = view === "offer" ? offer.title : view === "plan" ? "Сценарий и допы" : "Отзывы";

  return (
    <ResponsiveOverlay open onOpenChange={(open) => { if (!open) onView(null); }}
      variant="framed" heightMode="content" a11yTitle={title}
      title={view === "offer" ? undefined : (
        <button type="button" onClick={() => onView("offer")} className="flex items-center gap-1">
          <ChevronLeftIcon aria-hidden className="size-5" />{title}
        </button>
      )}
      footer={
        <div className="flex items-center justify-between gap-4 px-5 py-3">
          <span className="text-xl font-semibold tabular-nums">{money(offerTotalLabel(offer, selections))}</span>
          <button type="button" onClick={() => { onView(null); onAction(); }}
            className="h-12 shrink-0 rounded-full bg-primary px-8 text-base font-semibold text-white">{actionLabel}</button>
        </div>
      }>
      <div className="shrink-0 px-5 py-4 text-[#141210]">
        {view === "offer" && (
          <>
            {offer.coverImage && (
              <div className="relative aspect-[16/10] overflow-hidden rounded-[20px] bg-[#F6F1E9]">
                <Image src={offer.coverImage} alt="" fill sizes="(max-width: 768px) 100vw, 420px" className="object-cover" unoptimized />
              </div>
            )}
            {offer.rating && (
              <p className="m-0 mt-4 flex items-center gap-1 text-sm text-[#6F675F]">
                <StarIcon aria-hidden className="size-3.5 text-[#E0A100]" />{ratingText(offer.rating)}
              </p>
            )}
            <h2 className="m-0 mt-1.5 t-window">{offer.title}</h2>
            {offer.description && <p className="m-0 mt-2.5 text-base leading-6">{offer.description}</p>}
            <p className="m-0 mt-2.5 text-[15px] text-[#6F675F]">
              {[offer.businessName === offer.placeTitle ? null : offer.businessName, offer.placeTitle, offer.address].filter(Boolean).join(" · ")}
            </p>
            {offer.videoUrl && /^https:\/\//.test(offer.videoUrl) && (
              <a href={offer.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[15px] underline underline-offset-4">Смотреть видео</a>
            )}
            {included.length > 0 && (
              <>
                <Heading>Что входит</Heading>
                {included.map((item, index) => <p key={index} className="m-0 border-t border-[#ECE6DD] py-2.5">{item}</p>)}
              </>
            )}
            {program.length > 0 && <><Heading>Программа</Heading><Program steps={program} /></>}
            {addons.length > 0 && (
              <button type="button" onClick={() => onView("plan")} className="mt-2 h-12 w-full rounded-full bg-[#F6F1E9] text-sm font-semibold">Добавить к празднику</button>
            )}
            {reviews && reviews.length > 0 && (
              <>
                <Heading>Отзывы</Heading>
                <div className="flex gap-2 overflow-x-auto">
                  {reviews.slice(0, 5).map((review) => (
                    <button key={review.id} type="button" onClick={() => onView("reviews")} className="w-60 shrink-0 rounded-[20px] bg-[#F6F1E9] p-3.5 text-left">
                      <ReviewItem review={review} />
                      <span className="line-clamp-4 text-sm leading-5">{review.text}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {offerFacts(offer).length > 0 && (
              <>
                <Heading>Особенности и условия</Heading>
                <OfferFacts offer={offer} />
              </>
            )}
            <p className="m-0 mt-4 text-[13px] text-[#6F675F]">Исполнитель: {offer.businessName}. Точную цену и свободное время подтверждает он.</p>
          </>
        )}
        {view === "plan" && (
          <>
            <p className="m-0 text-[15px] text-[#6F675F]">{offer.title}</p>
            {program.length > 0 && <><Heading>Сценарий</Heading><Program steps={program} /></>}
            {addons.length > 0 && <Heading>Добавить к празднику</Heading>}
            {addons.map((addon) => {
              const quantity = selections.find((selection) => selection.addonId === addon.id)?.quantity ?? 0;
              const change = (next: number) => onSelections(setAddonQuantity(selections, addon, next));
              return (
                <div key={addon.id} className="flex items-center gap-2 border-t border-[#ECE6DD] py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{addon.title}</span>
                    <span className="block text-sm text-[#6F675F]">
                      {money(addonPriceLabel(addon.priceDeltaByn))}{addon.durationMinutes ? ` · +${addon.durationMinutes} мин` : ""}
                    </span>
                  </span>
                  {quantity > 0 && (
                    <>
                      <button type="button" aria-label={"Убрать: " + addon.title} onClick={() => change(quantity - 1)} className={ROUND}>−</button>
                      <b className="min-w-6 text-center tabular-nums" aria-live="polite">{quantity}</b>
                    </>
                  )}
                  <button type="button" aria-label={"Добавить: " + addon.title} disabled={quantity >= addon.maxQuantity}
                    onClick={() => change(quantity + 1)} className={ROUND + " text-[#A84A22]"}>+</button>
                </div>
              );
            })}
          </>
        )}
        {view === "reviews" && (
          <>
            <p className="m-0 mb-4 text-[15px] text-[#6F675F]">{offer.title}{offer.rating ? ` · ★ ${ratingText(offer.rating)}` : ""}</p>
            {reviews === null && <p role="status" className="m-0 text-[#6F675F]">Загружаем отзывы…</p>}
            {reviews?.length === 0 && <p className="m-0 text-[#6F675F]">Отзывов с текстом пока нет.</p>}
            {reviews?.map((review) => (
              <div key={review.id} className="border-t border-[#ECE6DD] py-3.5">
                <ReviewItem review={review} />
                <p className="m-0 leading-6">{review.text}</p>
                {review.reply && <p className="m-0 mt-2.5 rounded-2xl bg-[#F6F1E9] px-3.5 py-2.5 text-sm"><b>Ответ исполнителя.</b> {review.reply}</p>}
              </div>
            ))}
          </>
        )}
      </div>
    </ResponsiveOverlay>
  );
}
