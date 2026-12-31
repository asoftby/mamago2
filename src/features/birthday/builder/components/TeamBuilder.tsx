"use client";

import { useEffect, useState, type ComponentType, type SVGProps } from "react";
import { BalloonIcon, BuildingsIcon, CakeIcon, ConfettiIcon, GalleryIcon, StarIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { Switch } from "@/components/ui/switch";
import type { BirthdayCatalogItem, PartyCategoryKey } from "../lib/realCatalog";
import { catalogPriceLabel } from "../lib/catalogSelection";
import { PartyOfferCard } from "./PartyOfferCard";
import { OfferSheet, offerTotalLabel, type OfferView } from "./OfferSheet";
import type { AddonSelection } from "../lib/packageAddons";
import { money } from "../lib/money";
import { StepHeading } from "./StepHeading";

type Section = { key: string; title: string; icon: ComponentType<SVGProps<SVGSVGElement>>; categories: PartyCategoryKey[] };

const SECTIONS: Section[] = [
  { key: "show", title: "Аниматор и шоу", icon: ConfettiIcon, categories: ["ANIMATOR", "SHOW", "MASTER_CLASS", "PROGRAM"] },
  { key: "food", title: "Торт и еда", icon: CakeIcon, categories: ["CAKE", "FOOD"] },
  { key: "decor", title: "Декор", icon: BalloonIcon, categories: ["DECOR"] },
  { key: "photo", title: "Фотограф", icon: GalleryIcon, categories: ["PHOTO"] },
  { key: "other", title: "Другие услуги", icon: StarIcon, categories: ["OTHER"] },
];

const REQUEST_LABELS: Partial<Record<PartyCategoryKey, string>> = {
  ANIMATOR: "Аниматор", SHOW: "Шоу", MASTER_CLASS: "Мастер-класс", PROGRAM: "Программа",
  CAKE: "Торт", FOOD: "Угощения", DECOR: "Декор", PHOTO: "Фотограф",
};

type Props = {
  base: BirthdayCatalogItem;
  additions: BirthdayCatalogItem[];
  selectedAddonIds: string[];
  onToggleAddon: (id: string) => void;
  selectedCategoryKeys: PartyCategoryKey[];
  onToggleCategory: (category: PartyCategoryKey) => void;
  onReplaceBase: () => void;
  selections: readonly AddonSelection[];
  onSelections: (selections: AddonSelection[]) => void;
};

/** «Соберите команду»: основа уже выбрана, остальное включается переключателями. */
export function TeamBuilder({ base, additions, selectedAddonIds, onToggleAddon, selectedCategoryKeys, onToggleCategory, onReplaceBase, selections, onSelections }: Props) {
  const [view, setView] = useState<OfferView | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const inSection = (section: Section) => additions.filter((offer) => offer.category && section.categories.includes(offer.category));
  const open = SECTIONS.find((section) => section.key === openKey) ?? null;
  const openOffers = open ? inSection(open) : [];

  return (
    <section className="mx-auto flex max-w-[640px] flex-col gap-5" aria-label="Команда праздника">
      <StepHeading title="Соберите команду" lead="Площадка уже есть. Остальное по желанию." />
      <ul className="m-0 list-none divide-y divide-[#EFE9DF] p-0">
        <li className="flex items-center gap-3 py-3">
          <RowIcon icon={BuildingsIcon} active />
          <button type="button" onClick={() => setView(base.packageAddons?.length ? "plan" : "offer")} className="min-w-0 flex-1 text-left">
            <span className="block text-base font-semibold text-[#141210]">{base.title}</span>
            <span className="block text-sm text-[#6F675F]">{base.placeTitle} · {money(offerTotalLabel(base, selections))}</span>
            <span className="block text-sm font-medium text-[#A84A22]">{base.packageAddons?.length ? "Сценарий и допы" : "Подробнее"}</span>
          </button>
          <button type="button" onClick={onReplaceBase} className="h-11 shrink-0 rounded-full bg-[#F6F1E9] px-4 text-sm font-medium text-[#141210]">Заменить</button>
        </li>
        {SECTIONS.map((section) => {
          const offers = inSection(section);
          const chosen = offers.filter((offer) => selectedAddonIds.includes(offer.id));
          const requested = section.categories.filter((category) => selectedCategoryKeys.includes(category));
          // Что уже входит в пакет, заново не предлагаем.
          const included = offers.length === 0 && section.categories.some((category) => base.includedCategories.includes(category));
          if (section.key === "other" && offers.length === 0) return null;
          const on = included || chosen.length > 0 || requested.length > 0;
          const summary = included ? "Входит в пакет"
            : chosen.length > 0 || requested.length > 0
              ? [...chosen.map((offer) => `${offer.title} · ${catalogPriceLabel(offer)}`),
                ...requested.map((category) => `${REQUEST_LABELS[category]}: подберём`)].join(", ")
              : offers.length > 0 ? `Вариантов: ${offers.length}` : "Подберём по заявке";
          return (
            <li key={section.key} className="flex items-center gap-3 py-3">
              <button type="button" disabled={included} onClick={() => setOpenKey(section.key)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <RowIcon icon={section.icon} active={on} />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-[#141210]">{section.title}</span>
                  <span className="block truncate text-sm text-[#6F675F]">{money(summary)}</span>
                </span>
              </button>
              <Switch checked={on} disabled={included} aria-label={section.title}
                onCheckedChange={(next) => {
                  if (next) { setOpenKey(section.key); return; }
                  chosen.forEach((offer) => onToggleAddon(offer.id));
                  requested.forEach(onToggleCategory);
                }} />
            </li>
          );
        })}
      </ul>
      {view && (
        <OfferSheet offer={base} view={view} onView={setView} selections={selections} onSelections={onSelections}
          actionLabel="Готово" onAction={() => {}} />
      )}
      {open && (
        <ResponsiveOverlay open onOpenChange={(value) => { if (!value) setOpenKey(null); }}
          variant="framed" heightMode="content" title={open.title} a11yTitle={open.title}
          footer={<button type="button" onClick={() => setOpenKey(null)} className="h-12 w-full rounded-full bg-primary text-sm font-semibold text-white">Готово</button>}>
          <div className="flex flex-col gap-4 px-5 py-4">
            {openOffers.map((offer) => (
              <PartyOfferCard key={offer.id} offer={offer} type="addon" selected={selectedAddonIds.includes(offer.id)}
                onToggle={() => onToggleAddon(offer.id)} />
            ))}
            <div>
              <p className="m-0 mb-2 text-sm text-[#5C544B]">{openOffers.length > 0 ? "Или подберём исполнителя:" : "Готовых предложений пока нет. Подберём исполнителя по заявке:"}</p>
              <div className="flex flex-wrap gap-2">
                {open.categories.filter((category) => REQUEST_LABELS[category]).map((category) => {
                  const selected = selectedCategoryKeys.includes(category);
                  const taken = openOffers.some((offer) => offer.category === category && selectedAddonIds.includes(offer.id));
                  return (
                    <button key={category} type="button" disabled={taken} aria-pressed={selected} onClick={() => onToggleCategory(category)}
                      className={`h-11 rounded-full px-4 text-sm font-medium disabled:opacity-40 ${selected ? "bg-primary text-white" : "bg-[#F6F1E9] text-[#141210]"}`}>
                      {REQUEST_LABELS[category]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </ResponsiveOverlay>
      )}
    </section>
  );
}

function RowIcon({ icon: Icon, active }: { icon: Section["icon"]; active: boolean }) {
  return (
    <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${active ? "bg-[#FFE8DC] text-[#A84A22]" : "bg-[#F6F1E9] text-[#6F675F]"}`}>
      <Icon className="size-6" />
    </span>
  );
}
