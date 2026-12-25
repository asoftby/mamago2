"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";

type ClassesChipBarProps = {
  chips: Array<{
    id: string;
    title: string;
    slug: string;
  }>;
  activeChipSlug: string;
};

export function ClassesChipBar({
  chips,
  activeChipSlug,
}: ClassesChipBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const items = useMemo<ChipItem[]>(
    () =>
      chips.map((chip) => ({
        id: chip.id,
        label: chip.title,
        active: chip.slug === activeChipSlug,
        onClick: () => {
          const params = new URLSearchParams(searchParams.toString());
          params.delete("chip");
          params.delete("page");
          // Язык и направление относятся к своему разделу.
          params.delete("lang");
          params.delete("dir");
          const basePath = pathname.replace(/\/classes(?:\/[^/]+)?$/, "/classes");
          const destination = chip.slug === "all" ? basePath : `${basePath}/${encodeURIComponent(chip.slug)}`;
          const next = params.toString();
          router.push(next ? `${destination}?${next}` : destination, { scroll: false });
        },
        className:
          chip.slug === activeChipSlug
            ? "border-[#EF8759] bg-[#EF8759] text-white"
            : "border-[#E7DED9] bg-[#FFF8F4] text-neutral-800 hover:border-border-brand-soft hover:bg-brand-soft",
      })),
    [activeChipSlug, chips, pathname, router, searchParams],
  );

  return <ChipsRow items={items} layout="scroll" aria-label="Категории занятий" />;
}
