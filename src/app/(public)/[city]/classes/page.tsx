import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { listDiscoveryClassChips } from "@/server/discovery/classChips";
import { CityShell } from "@/components/city/CityShell";
import { buildCityClassesListingMetadata } from "@/lib/seo/cityKudaListingMetadata";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";

interface PageProps {
  params: Promise<{ city: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { city: citySlug } = await params;
  const query = await searchParams;
  const discoveryKeys = new Set(["preset", "from", "to", "dateFrom", "dateTo", "when", "age", "category", "genre", "format", "metro", "district", "nearby", "free", "priceMin", "priceMax", "adultOnly", "chip"]);
  const isFiltered = Object.keys(query).some((key) => discoveryKeys.has(key));
  const metadata = await buildCityClassesListingMetadata(citySlug);
  if (isFiltered) metadata.robots = { index: false, follow: true };
  return applyGlobalRobotsOverride(metadata);
}

export default async function ClassesPage({ params, searchParams }: PageProps) {
  const { city: citySlug } = await params;
  const resolvedSearchParams = await searchParams;

  const requestedChip = Array.isArray(resolvedSearchParams.chip) ? resolvedSearchParams.chip[0] : resolvedSearchParams.chip;
  if (requestedChip && requestedChip !== "all") {
    const chips = await listDiscoveryClassChips();
    if (chips.some((chip) => chip.isActive && chip.slug === requestedChip)) {
      const rest = new URLSearchParams();
      for (const [key, value] of Object.entries(resolvedSearchParams)) {
        if (key === "chip" || value === undefined) continue;
        for (const part of Array.isArray(value) ? value : [value]) rest.append(key, part);
      }
      const suffix = rest.toString();
      permanentRedirect(`/${citySlug}/classes/${encodeURIComponent(requestedChip)}${suffix ? `?${suffix}` : ""}`);
    }
  }
  return (
    <CityShell
      citySlug={citySlug}
      intent="classes"
      searchParams={resolvedSearchParams}
    />
  );
}
