"use client";

import { BookIcon, BrushIcon, CakeIcon, GalleryIcon, GamepadIcon, GiftIcon, MapPointIcon, MusicIcon, StarIcon, TheatreIcon } from "@/components/icons/solar";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { OfferSectionFilters } from "./OfferSectionFilters";

/** «Что» of a party: the turnkey package and the service kinds (PartyCategory). */
const KINDS: Array<[value: string, label: string, Icon: typeof StarIcon]> = [
  ["PACKAGE", "Под ключ", GiftIcon], ["VENUE", "Площадка", MapPointIcon], ["ANIMATOR", "Аниматор", TheatreIcon],
  ["SHOW", "Шоу", MusicIcon], ["MASTER_CLASS", "Мастер-класс", BrushIcon], ["CAKE", "Торт", CakeIcon],
  ["FOOD", "Угощения", BookIcon], ["DECOR", "Декор", StarIcon], ["PHOTO", "Фото", GalleryIcon], ["PROGRAM", "Программа", GamepadIcon],
];

export function BirthdayFilters({ citySlug, onApply }: { citySlug: string; onApply?: () => void }) {
  const { applied, actions } = useDiscoveryFilters();
  return (
    <OfferSectionFilters
      facetsPath={`/api/discovery/birthday/facets?city=${citySlug}`}
      noun={["предложение", "предложения", "предложений"]}
      what={KINDS.map(([value, label, Icon]) => {
        const active = applied.categories[0] === value;
        return { key: value, label, Icon, active, onClick: () => actions.setDraft({ categories: active ? [] : [value] }) };
      })}
      onApply={onApply}
    />
  );
}
