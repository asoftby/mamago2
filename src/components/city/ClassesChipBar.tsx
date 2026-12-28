"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";

/** Address of a class category, keeping the chosen filters. */
export function classChipHref(pathname: string, search: string, slug: string): string {
  const params = new URLSearchParams(search);
  params.delete("chip");
  params.delete("page");
  const basePath = pathname.replace(/\/classes(?:\/[^/]+)?$/, "/classes");
  const destination = slug === "all" ? basePath : `${basePath}/${encodeURIComponent(slug)}`;
  const next = params.toString();
  return next ? `${destination}?${next}` : destination;
}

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
        onClick: () => router.push(classChipHref(pathname, searchParams.toString(), chip.slug), { scroll: false }),
      })),
    [activeChipSlug, chips, pathname, router, searchParams],
  );

  return <ChipsRow items={items} layout="scroll" aria-label="Категории занятий" />;
}
