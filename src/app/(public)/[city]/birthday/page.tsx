import type { Metadata } from "next";
import { CityShell } from "@/components/city/CityShell";
import { buildCityBirthdayListingMetadata } from "@/lib/seo/cityKudaListingMetadata";
import { applyGlobalRobotsOverride } from "@/lib/seo/globalNoindex";

interface PageProps {
  params: Promise<{ city: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { city: citySlug } = await params;
  const metadata = await buildCityBirthdayListingMetadata(citySlug);
  // LX-11/D5: indexable when the section is public; the proxy 404s it otherwise.
  return applyGlobalRobotsOverride(metadata);
}

export default async function BirthdayPage({ params, searchParams }: PageProps) {
  const { city: citySlug } = await params;
  const resolvedSearchParams = await searchParams;

  return <CityShell citySlug={citySlug} intent="birthday" searchParams={resolvedSearchParams} />;
}
