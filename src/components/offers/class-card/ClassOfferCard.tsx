"use client";

import type { ReactNode } from "react";
import { MapPin } from "@/components/icons/solar";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import type { ClassCard, ClassCardGroup } from "@/lib/offers/classCard";
import { ClassGroupRow, ClassGroupSlide } from "./ClassGroups";
import { OfferReviewsRow, REVIEWS_PANEL_ID } from "./OfferReviewsPanel";

/** Карточка занятия: тот же вид, что у карточки праздника, с группами вместо программ. */
export function ClassOfferCard({ card, openGroupId, onOpenGroup, renderCta, imageSlot, footerSlot, className }: {
  card: ClassCard;
  openGroupId: string | null;
  onOpenGroup: (id: string | null) => void;
  /** `null` — кнопка всего занятия, иначе кнопка открытой группы. */
  renderCta: (group: ClassCardGroup | null) => ReactNode;
  imageSlot?: ReactNode;
  footerSlot?: ReactNode;
  className?: string;
}) {
  const mainCta = renderCta(null);
  return (
    <ClassGroupSlide
      groups={card.groups}
      openId={openGroupId}
      onOpenChange={onOpenGroup}
      subtitle={[card.title, card.place?.name].filter(Boolean).join(" · ")}
      renderCta={renderCta}
      reviews={card.reviews}
      className={className}
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="relative h-48 shrink-0 overflow-hidden bg-muted sm:h-[260px]">
          {card.imageUrl ? (
            // Обложка может быть на внешнем домене, поэтому обычный img.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">{card.kicker}</p>
          )}
          {imageSlot}
        </div>
        <div className="space-y-4 p-5 sm:p-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{card.kicker}</p>
            <h2 className="mt-1 break-words text-xl font-semibold leading-tight sm:text-2xl">{card.title || "Название занятия"}</h2>
          </div>
          {card.place ? (
            <p className="flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 break-words">
                {card.place.name}
                {card.place.address ? <span className="block text-muted-foreground">{card.place.address}</span> : null}
              </span>
            </p>
          ) : null}
          {card.tags.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {card.tags.map((tag) => (
                <li key={tag} className="rounded-xl border border-border/40 bg-muted/70 px-3 py-1.5 text-sm">{tag}</li>
              ))}
            </ul>
          ) : null}
          {card.description ? <p className="break-words text-[15px] leading-relaxed text-muted-foreground">{card.description}</p> : null}
          {card.groups.length > 0 ? (
            <div className="space-y-2.5">
              {card.groups.map((group) => <ClassGroupRow key={group.id} group={group} onOpen={() => onOpenGroup(group.id)} />)}
            </div>
          ) : null}
          {card.reviews ? <OfferReviewsRow reviews={card.reviews} onOpen={() => onOpenGroup(REVIEWS_PANEL_ID)} /> : null}
          {footerSlot}
        </div>
      </div>
      {card.priceFrom || mainCta ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-background p-4 sm:px-6">
          <div>
            <p className="text-xl font-semibold">{card.priceFrom ? renderCurrencyText(card.priceFrom) : "Цена по запросу"}</p>
            {card.groups.length > 1 && card.priceFrom ? (
              <p className="text-xs text-muted-foreground">зависит от группы и тарифа</p>
            ) : null}
          </div>
          {mainCta}
        </div>
      ) : null}
    </ClassGroupSlide>
  );
}
