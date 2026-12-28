"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { classChipHref } from "@/components/city/ClassesChipBar";
import { BookIcon, BrushIcon, GalleryIcon, GamepadIcon, MapPointIcon, MusicIcon, SportIcon, StarIcon, TheatreIcon } from "@/components/icons/solar";
import { CLASS_DIRECTIONS, CLASS_LANGUAGES, CLASS_LANGUAGE_SECTION } from "@/lib/offers/classTaxonomy";
import { OfferSectionFilters } from "./OfferSectionFilters";

const CHIP_ICONS: Record<string, typeof StarIcon> = {
  clubs: GamepadIcon, sections: StarIcon, courses: BookIcon, camps: MapPointIcon, workshops: BrushIcon,
  sport: SportIcon, languages: BookIcon, science: StarIcon, it: GamepadIcon, creativity: GalleryIcon, music: MusicIcon, dance: TheatreIcon,
};

type Chip = { id: string; title: string; slug: string };

/** Filters of «Занятия»: the «Что» tiles are the section chips of the address. */
export function ClassesFilters({ citySlug, onApply }: { citySlug: string; onApply?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [chips, setChips] = useState<Chip[]>([]);
  const activeChip = pathname.match(/\/classes\/([^/]+)/)?.[1] ?? "all";

  useEffect(() => {
    let cancelled = false;
    fetch("/api/public/discovery/class-chips")
      .then((response) => (response.ok ? response.json() : []))
      .then((data: Chip[]) => { if (!cancelled) setChips(data.filter((chip) => chip.slug !== "all")); })
      .catch(() => { /* the section stays hidden */ });
    return () => { cancelled = true; };
  }, []);

  // Язык и направление принадлежат разделу: при смене раздела сбрасываются.
  const openChip = (slug: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("topic");
    router.push(classChipHref(pathname, params.toString(), slug), { scroll: false });
  };

  return (
    <OfferSectionFilters
      facetsPath={`/api/discovery/classes/facets?city=${citySlug}&chip=${activeChip}`}
      noun={["занятие", "занятия", "занятий"]}
      formats
      topics={activeChip === CLASS_LANGUAGE_SECTION ? { title: "Язык", options: CLASS_LANGUAGES }
        : CLASS_DIRECTIONS[activeChip] ? { title: "Направление", options: CLASS_DIRECTIONS[activeChip] } : null}
      what={chips.map((chip) => ({
        key: chip.id,
        label: chip.title,
        Icon: CHIP_ICONS[chip.slug] ?? StarIcon,
        active: chip.slug === activeChip,
        onClick: () => openChip(chip.slug === activeChip ? "all" : chip.slug),
      }))}
      onApply={onApply}
      onReset={() => { if (activeChip !== "all") router.push(classChipHref(pathname, "", "all"), { scroll: false }); }}
    />
  );
}
