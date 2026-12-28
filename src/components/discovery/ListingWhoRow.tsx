"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { HomeWhoRow } from "@/features/city-home/components/HomeWhoRow";
import { mapPlanParticipantsToAudience } from "@/lib/family/audienceSyncMapper";
import { useWhoSelection } from "./DiscoveryWhoFilter";

/** Family circles over a listing: the chosen people set the age filter, which stays editable in filters. */
export function ListingWhoRow({ citySlug }: { citySlug: string }) {
  const family = useFamilyPersona();
  const { applied, actions } = useDiscoveryFilters();
  const select = useWhoSelection(actions.setDraft);
  const ageInUrl = useSearchParams().has("age");
  const synced = useRef(false);

  // Circles chosen earlier apply on arrival; an age in the address wins.
  useEffect(() => {
    if (synced.current || !family || family.loading) return;
    synced.current = true;
    if (ageInUrl || !family.selectedPersonaIds.length) return;
    const age = mapPlanParticipantsToAudience(family.selectedPersonaIds, family.personas);
    if (age.length) actions.setDraft({ age, profile: null, adultOnly: false });
  }, [family, ageInUrl, actions]);

  return <HomeWhoRow citySlug={citySlug} onSelect={select} customAge={applied.age.length > 0} />;
}
