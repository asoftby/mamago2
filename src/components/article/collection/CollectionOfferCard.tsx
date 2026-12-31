"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CollectionEventMediaGallery } from "./CollectionEventMediaGallery";
import { CampShiftBookingOverlay } from "@/components/offers/CampShiftBookingOverlay";
import type { ResolvedOfferEmbedCard } from "@/lib/article/articleMvpRenderData";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CardSectionContent } from "./CardSectionContent";
import { Phone } from "@/components/icons/solar";
import { CollectionLeadSheet } from "./CollectionLeadSheet";
import { collectionPrimaryAction } from "@/lib/article/collectionCardCta";
import { LEAD_RETURN_PARAM } from "@/lib/article/collectionLeadForm";
import { ClassRequestOverlay } from "@/components/offers/class-card/ClassRequestOverlay";
import { packageAddonPriceAndDuration } from "@/lib/birthday/packageAddonPriceAndDuration";
import type { AddonSelection, PublicPackageAddon } from "@/lib/birthday/packageAddonConfiguration";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { CollectionClassGroups } from "./CollectionClassGroups";
import { CollectionPackageAddons } from "./CollectionPackageAddons";
import { CollectionNote, CollectionRating, CollectionVenueQuote } from "./CollectionCardParts";
import { OfferDisclosure } from "./OfferDisclosure";

type TabId = "about" | "price" | "terms";
const TAB_LABELS: Record<TabId, string> = { about: "Праздник", price: "Цены", terms: "Условия" };
const SECTION_TAB: Record<string, TabId> = { prices: "price", promo: "price", terms: "terms", prepayment: "terms", cancellation: "terms", accommodation: "terms", bring: "terms", hours: "terms", faq: "terms", address: "terms" };

const CHIP_TONES = ["bg-[#FDEBDD]", "bg-[#E6F0E4]", "bg-[#FFF2C2]"];

/** Всё для решения: что входит, группа или дополнения, цена и действие. */
export function OfferBody({ card }: { card: ResolvedOfferEmbedCard }) {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const action = collectionPrimaryAction(card);
  const hasLead = action === "lead";

  const classCard = card.classCard?.action === "REQUEST" ? card.classCard : null;
  const [groupId, setGroupId] = useState(classCard?.groups[0]?.id ?? "");
  const [classOpen, setClassOpen] = useState(false);
  const group = classCard?.groups.find((item) => item.id === groupId) ?? null;

  const pack = card.packageComposition;
  // Выбор дополнений уходит в заявку только у пакета; у остальных список для чтения.
  const revision = card.party?.mode === "PACKAGE" ? pack?.revision ?? null : null;
  const [selections, setSelections] = useState<AddonSelection[]>([]);
  const addonsKey = `collection-addons:${card.offerId}`;
  const choose = (next: AddonSelection[]) => {
    setSelections(next);
    window.sessionStorage.setItem(addonsKey, JSON.stringify({ revision, selections: next }));
  };
  // Выбор переживает вход в аккаунт; при новых условиях старый выбор не восстанавливается.
  useEffect(() => {
    if (!revision) return;
    const saved = JSON.parse(window.sessionStorage.getItem(addonsKey) ?? "null") as { revision: string; selections: AddonSelection[] } | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- одноразовое восстановление из хранилища
    if (saved?.revision === revision) setSelections(saved.selections);
  }, [addonsKey, revision]);

  const extra = selections.length && pack
    ? packageAddonPriceAndDuration(pack.addons as PublicPackageAddon[], selections) : null;
  const totalLabel = extra && card.basePriceByn != null
    ? `${card.priceLabel?.startsWith("от") || extra.unknownPriceCount ? "от " : ""}${(card.basePriceByn + Number(extra.knownPriceByn)).toLocaleString("ru-RU")} BYN`
    : card.priceLabel;

  // Возврат после входа: ?leadOffer=<id> открывает лист с сохранённой формой.
  useEffect(() => {
    if (!hasLead) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(LEAD_RETURN_PARAM) !== card.offerId) return;
    url.searchParams.delete(LEAD_RETURN_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    rootRef.current?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- одноразовое открытие по маркеру возврата
    setLeadOpen(true);
  }, [hasLead, card.offerId]);
  const phone = card.ctaPhone ?? null;
  // `!`: стили ссылок статьи (text-primary, underline) иначе перебивают кнопки внутри карточки.
  const primaryClass = "flex min-h-13 flex-1 items-center justify-center rounded-full bg-[#E86A3A] px-5 text-[15px] font-semibold !text-white !no-underline transition-colors hover:bg-[#C24E22] hover:!text-white";
  const primaryLabel = classCard ? "Записаться" : card.ctaLabel || "Подробнее";
  const shift = card.ctaMode === "camp-shift" ? card.schedulePreview[0] ?? null : null;
  const price = group?.priceFrom || totalLabel;
  const sectionsOf = (id: TabId) => (card.sections ?? []).filter((section) => (SECTION_TAB[section.id] ?? "about") === id);
  const tabs = (["about", "price", "terms"] as const).filter((id) =>
    sectionsOf(id).length > 0
    || (id === "price" && Boolean(pack?.addons.length))
    || (id === "terms" && Boolean(card.venuePitch || card.visitorNote)));
  const [picked, setTab] = useState<TabId>("about");
  const tab = tabs.includes(picked) ? picked : tabs[0] ?? "about";
  const labels = card.party ? TAB_LABELS : { ...TAB_LABELS, about: "Занятие" };
  return (
    <div ref={rootRef} className="flex flex-col gap-3 pt-3">
      {card.mediaItems?.length ? (
        <CollectionEventMediaGallery items={card.mediaItems} title={card.title} slideClassName="aspect-[4/3] md:aspect-square" />
      ) : null}
      {tabs.length > 1 ? (
        <SegmentedControl aria-label="Разделы предложения" className="[&_button]:!text-[14px]" value={tab} onChange={setTab}
          options={tabs.map((id) => ({ value: id, label: labels[id] }))} />
      ) : null}
      {tab === "about" && pack?.included.length ? (
        <ul aria-label="Что входит" className="!m-0 flex !list-none flex-wrap gap-1.5 !p-0">
          {pack.included.map((item, index) => (
            <li key={item.id} className={`!m-0 !list-none rounded-full px-3 py-1 text-[13px] ${CHIP_TONES[index % CHIP_TONES.length]}`}>{item.title}</li>
          ))}
        </ul>
      ) : null}
      {tab === "about" && classCard && classCard.groups.length ? <CollectionClassGroups groups={classCard.groups} groupId={groupId} onChange={setGroupId} /> : null}
      {tab === "price" && pack?.addons.length ? <CollectionPackageAddons addons={pack.addons} selections={selections} onChange={revision ? choose : undefined} /> : null}
      {sectionsOf(tab).map((section, index) => (
        <section key={section.id} aria-label={section.title} className={`text-[14.5px] leading-relaxed text-[#3A332B] [&_li]:!m-0 [&_ul]:!m-0 ${index ? "border-t border-[#ECE6DD] pt-3" : ""}`}>
          <p className="!mb-1 !mt-0 text-[15px] font-semibold text-[#141210]">{section.title}</p>
          {section.id === "about" || section.id === "address"
            ? section.lines.map((line) => <p key={line} className="!m-0 !mb-1.5">{line}</p>)
            : <CardSectionContent section={section} />}
        </section>
      ))}
      {tab === "about" && card.ratingCount ? <div><CollectionRating value={card.ratingValue} count={card.ratingCount} /></div> : null}
      {tab === "terms" && card.venuePitch ? <CollectionVenueQuote text={card.venuePitch} /> : null}
      {tab === "terms" && card.visitorNote ? <CollectionNote text={card.visitorNote} /> : null}
      {shift?.dateFrom ? <p className="!m-0 text-sm text-[#6F675F]">{shift.dateFrom}{shift.dateTo ? ` — ${shift.dateTo}` : ""}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        {price ? (
          <p aria-live="polite" className="!m-0 whitespace-nowrap text-2xl font-semibold">{renderCurrencyText(normalizeUiCurrencyText(price), { iconSize: "xs" })}</p>
        ) : null}
        {classCard ? (
          <button type="button" onClick={() => setClassOpen(true)} className={primaryClass}>{primaryLabel}</button>
        ) : action === "lead" ? (
          <button type="button" onClick={() => setLeadOpen(true)} className={primaryClass}>Оставить заявку</button>
        ) : action === "camp-shift" && shift ? (
          <button type="button" onClick={() => setBookingOpen(true)} className={primaryClass}>{primaryLabel}</button>
        ) : action === "phone" && phone ? (
          <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={primaryClass}>{primaryLabel}</a>
        ) : action === "external" && card.ctaHref ? (
          <a href={card.ctaHref} target="_blank" rel="noopener noreferrer" className={primaryClass}>{primaryLabel}</a>
        ) : (
          <Link href={card.href} className={primaryClass}>{primaryLabel}</Link>
        )}
      </div>
      {phone && action !== "phone" ? (
        <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold !text-[#141210]">
          <Phone className="size-4" aria-hidden="true" />
          {phone}
        </a>
      ) : null}
      <Link href={card.href} className="text-center text-[13px] font-medium !text-[#6F675F] underline-offset-4 hover:underline">Всё о предложении</Link>
      {card.ctaMode === "camp-shift" && shift ? (
        <CampShiftBookingOverlay open={bookingOpen} onOpenChange={setBookingOpen} offerId={card.offerId} offerTitle={card.title} shift={shift} shifts={card.schedulePreview} />
      ) : null}
      {hasLead ? (
        <CollectionLeadSheet card={{ ...card, priceLabel: totalLabel }} open={leadOpen} onOpenChange={setLeadOpen}
          packageAddons={revision && selections.length ? { packageId: card.offerId, revision, selections } : undefined} />
      ) : null}
      {classCard ? <ClassRequestOverlay open={classOpen} onOpenChange={setClassOpen} card={classCard} groupId={groupId || null} /> : null}
    </div>
  );
}

/** Отдельное предложение в публикации: раскрыто сразу. */
export function CollectionOfferCard({ card }: { card: ResolvedOfferEmbedCard }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="not-prose my-8 rounded-[24px] bg-[#F6F1E9] p-2 font-sans text-[#141210] [&_a]:!no-underline [&_img]:!m-0">
      <OfferDisclosure title={card.title} imageUrl={card.imageUrl} open={open} onToggle={() => setOpen((value) => !value)}
        meta={[card.ageLabel, card.placeName || card.formatLabel].filter(Boolean).join(" · ")}>
        <OfferBody card={card} />
      </OfferDisclosure>
    </div>
  );
}
