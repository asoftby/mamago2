"use client";

import { StepHeading } from "../StepHeading";
import Link from "next/link";
import { useRef, useState } from "react";
import { PartyOfferCard } from "../PartyOfferCard";
import { TeamBuilder } from "../TeamBuilder";
import { useOfferAvailability, type AvailabilitySlot } from "../../hooks/useOfferAvailability";
import type { BirthdayCatalogItem, PartyCategoryKey } from "../../lib/realCatalog";
import type { BuilderSelection, PlaceType } from "../../types/builder";
import type { AddonSelection } from "../../lib/packageAddons";
import { eligibleAddons, isAllowedBase, placeTypeForBase } from "../../lib/catalogSelection";

type Props = {
  citySlug: string;
  offers: BirthdayCatalogItem[];
  allOfferCount: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  placeType: PlaceType | null;
  selectedBaseId: string | null;
  selectedAddonIds: string[];
  onSelectBase: (id: string) => void;
  onToggleAddon: (id: string) => void;
  selectedCategoryKeys?: PartyCategoryKey[];
  themeSlugs?: string[];
  /** День и время, выбранные на первом шаге; null, если время не важно. */
  slot?: AvailabilitySlot | null;
  onToggleCategory?: (category: PartyCategoryKey) => void;
  packageAddons?: BuilderSelection["packageAddons"];
  onPackageAddons?: (value: BuilderSelection["packageAddons"]) => void;
};

const TOP_COUNT = 3;

const matchesTheme = (offer: BirthdayCatalogItem, themeSlugs: string[]) =>
  Boolean(offer.interestSlugs?.some((slug) => themeSlugs.includes(slug)));

/** Сначала под тематику, затем с лучшим рейтингом; без рейтинга — в порядке каталога. */
export function rankOffers(offers: BirthdayCatalogItem[], themeSlugs: string[] = []): BirthdayCatalogItem[] {
  return [...offers].sort((a, b) =>
    Number(matchesTheme(b, themeSlugs)) - Number(matchesTheme(a, themeSlugs)) ||
    (b.rating?.value ?? 0) - (a.rating?.value ?? 0));
}

const slotLabel = (slot: AvailabilitySlot) =>
  new Date(`${slot.date}T00:00:00Z`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) + `, ${slot.timeFrom}`;

export function StepPick({
  citySlug, offers, allOfferCount, loading, error, onRetry, placeType,
  selectedBaseId, selectedAddonIds, onSelectBase, onToggleAddon,
  selectedCategoryKeys = [], onToggleCategory = () => {}, themeSlugs = [], slot = null,
  packageAddons = null, onPackageAddons = () => {},
}: Props) {
  const venueMode = placeType === "VENUE" || placeType === "PACKAGE";
  const [showAll, setShowAll] = useState(false);
  const [ownTeam, setOwnTeam] = useState(false);
  const allBases = rankOffers(offers.filter((offer) =>
    placeType ? isAllowedBase(offer, placeType) : placeTypeForBase(offer) !== null), themeSlugs);
  // «Соберите сами»: сначала площадка, затем исполнители по разделам.
  const venues = allBases.filter((offer) => offer.category === "VENUE");
  const bases = ownTeam ? venues : allBases;
  const selectionsFor = (offer: BirthdayCatalogItem) =>
    packageAddons?.packageId === offer.id ? packageAddons.selections : [];
  const setSelectionsFor = (offer: BirthdayCatalogItem) => (selections: AddonSelection[]) =>
    onPackageAddons({ packageId: offer.id, revision: offer.packageAddonRevision ?? null, selections });
  const bestRating = Math.max(0, ...bases.map((offer) => offer.rating?.value ?? 0));
  const shownBases = showAll || ownTeam ? bases : bases.filter((offer, index) => index < TOP_COUNT || offer.id === selectedBaseId);
  const base = bases.find((offer) => offer.id === selectedBaseId);
  const gridRef = useRef<HTMLDivElement>(null);
  const availability = useOfferAvailability(!loading && !error && !base ? shownBases.map((offer) => offer.id) : [], slot, gridRef);
  const additions = eligibleAddons(offers, selectedBaseId, placeType);

  if (loading) return <section className="mx-auto max-w-3xl py-16 text-center"
    role="status">Загружаем опубликованные предложения организаторов…</section>;

  if (error) return (
    <section className="mx-auto max-w-3xl space-y-4 py-16 text-center" role="alert">
      <h2 className="text-[19px] font-semibold text-[#141210]">Каталог временно недоступен</h2>
      <p className="text-stone-600">{error}. Заявки не отправлены.</p>
      <button className="rounded-full bg-primary px-6 py-3 font-semibold text-white" onClick={onRetry}>Повторить загрузку</button>
    </section>
  );

  if (offers.length === 0) return (
    <section className="mx-auto max-w-3xl space-y-4 py-16 text-center">
      <h2 className="text-[24px] font-semibold text-[#141210]">
        {allOfferCount === 0 ? "Пока нет опубликованных предложений" : "По выбранным условиям нет предложений"}
      </h2>
      <p className="text-stone-600">
        {allOfferCount === 0
          ? "Для этого города ещё нет одобренных услуг."
          : "Попробуйте изменить бюджет или параметры праздника на предыдущем шаге."}
        {" "}Никаких бронирований и подтверждений не создано.
      </p>
      <Link className="inline-flex rounded-full bg-primary px-6 py-3 font-semibold text-white"
        href={"/" + citySlug + "/birthday"}>Посмотреть раздел праздников</Link>
    </section>
  );

  if (base) return (
    <TeamBuilder base={base} additions={additions} selectedAddonIds={selectedAddonIds} onToggleAddon={onToggleAddon}
      selectedCategoryKeys={selectedCategoryKeys} onToggleCategory={onToggleCategory} onReplaceBase={() => onSelectBase(base.id)}
      selections={selectionsFor(base)} onSelections={setSelectionsFor(base)} />
  );

  const title = ownTeam ? "Выберите площадку" : bases.length >= TOP_COUNT ? "Три праздника для вас" : "Праздники для вас";
  return (
    <section className="space-y-9" aria-label="Реальные предложения для праздника">
      <StepHeading title={title} lead={!placeType
        ? "Площадки, пакеты и услуги с выездом. Цена предварительная, свободное время подтвердит бизнес."
        : venueMode
        ? "Площадка или готовый пакет. Цена предварительная, свободное время подтвердит бизнес."
        : "Основная услуга или выездной пакет. Цена предварительная, свободное время подтвердит бизнес."} />
      <div className="space-y-4">
        {bases.length === 0 ? (
          <p className="rounded-[20px] bg-[#F6F1E9] p-5 text-[#5C544B]">
            Для выбранного формата подходящей основной услуги не найдено. Вернитесь к формату или измените бюджет.
          </p>
        ) : (
          <div ref={gridRef} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shownBases.map((offer, index) => (
              <PartyOfferCard key={offer.id} offer={offer} selected={selectedBaseId === offer.id}
                badge={index === 0 && bases.length > 1 && matchesTheme(offer, themeSlugs) ? "Под вашу тематику"
                  : index === 0 && bases.length > 1 && offer.rating && offer.rating.value === bestRating ? "Лучший по отзывам"
                  : offer.productType === "PARTY_PACKAGE" ? "Готовый пакет" : undefined}
                free={slot && availability[offer.id] === "AVAILABLE" ? `Свободно: ${slotLabel(slot)}`
                  : slot && availability[offer.id] === "UNAVAILABLE" ? `Занято: ${slotLabel(slot)}` : undefined}
                onToggle={() => onSelectBase(offer.id)} type="base"
                selections={selectionsFor(offer)} onSelections={setSelectionsFor(offer)} />
            ))}
          </div>
        )}
        {bases.length > shownBases.length && (
          <button type="button" onClick={() => setShowAll(true)} className="h-12 w-full rounded-full bg-[#F6F1E9] text-sm font-semibold text-[#141210] sm:w-auto sm:px-8">
            Показать ещё {bases.length - shownBases.length}
          </button>
        )}
        {venues.length > 0 && venues.length < allBases.length && (
          <button type="button" onClick={() => setOwnTeam((value) => !value)} className="flex w-full flex-col rounded-[20px] bg-[#F6F1E9] p-4 text-left">
            <span className="text-base font-semibold text-[#141210]">{ownTeam ? "Вернуться к готовым праздникам" : "Ни один не подходит?"}</span>
            {!ownTeam && <span className="text-sm text-[#5C544B]">Соберите сами: площадка и исполнители</span>}
          </button>
        )}
      </div>
    </section>
  );
}
