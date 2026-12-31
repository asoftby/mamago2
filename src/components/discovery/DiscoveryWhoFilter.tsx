"use client";

import { useState } from "react";
import { ChevronDown } from "@/components/icons/solar";
import type { DiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { AgePanel } from "@/components/site/header/search-segments/AgePanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MobileOverlayResetAction } from "@/components/mobile/MobileOverlayResetAction";
import { MobileOverlayPrimaryAction } from "@/components/mobile/MobileOverlayPrimaryAction";
import { useIsMobile } from "@/hooks/use-mobile";
import { Chip } from "@/components/ui/Chip";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { useDiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { AGE_GROUPS } from "@/features/filters/age/ageGroups";
import { mapPlanParticipantsToAudience } from "@/lib/family/audienceSyncMapper";
import { ClearableQuickFilterChip } from "./ClearableQuickFilterChip";
import { filterPillClass } from "./filterStyles";

/** Выбор «для кого»: семья и фильтр по возрасту всегда меняются вместе. */
export function useWhoSelection(setDraft: (patch: Partial<DiscoveryFilters>) => void) {
  const family = useFamilyPersona();
  return (ids: string[]) => {
    if (!family) return;
    family.setSelectedPersonaIds(ids);
    setDraft({ profile: null, age: mapPlanParticipantsToAudience(ids, family.personas), adultOnly: false });
  };
}

/**
 * «Возраст» в фильтрах. Своих выбирают кругами над списком, и их возраст отмечается здесь сам;
 * ручной выбор снимает круги.
 */
export function DiscoveryWhoFilter({ inline = false }: { inline?: boolean }) {
  const { applied, actions } = useDiscoveryFilters();
  const family = useFamilyPersona();
  const [open, setOpen] = useState(false);
  const mobile = useIsMobile();
  // Возраст выбранных кругами отмечен здесь же; ручное изменение начинается с него и снимает круги.
  const fromFamily = Boolean(family?.selectedPersonaIds.length);
  const agesLabel = applied.age.length === 1
    ? AGE_GROUPS.find(group => group.value === applied.age[0])?.label
    : applied.age.length > 1 ? `${applied.age.length} возраста` : null;
  const label = agesLabel ?? "Возраст";
  const hasWhoFilter = Boolean(applied.age.length || applied.profile || applied.adultOnly);

  const clearWho = (close = true) => {
    family?.setSelectedPersonaIds([]);
    actions.setDraft({ age: [], profile: null, adultOnly: false });
    if (close) setOpen(false);
  };

  const panel = (
    <AgePanel
      onClose={() => setOpen(false)}
      embedded
      chipClass={inline ? filterPillClass : undefined}
      applied={applied}
      actions={{ setDraft: patch => {
        if (!Array.isArray(patch.age)) { actions.setDraft(patch); return; }
        if (fromFamily) family?.setSelectedPersonaIds([]);
        actions.setDraft({ age: patch.age, profile: null, adultOnly: false });
      } }}
    />
  );

  if (inline) {
    return <fieldset>
      <legend className="mb-3 text-[19px] font-semibold tracking-[-0.015em]">Возраст</legend>
      {panel}
    </fieldset>;
  }

  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <ClearableQuickFilterChip active={hasWhoFilter} clearLabel="Сбросить возраст и профиль" onClear={clearWho}>
          <SheetTrigger asChild>
            <Chip active={hasWhoFilter} className={`h-11 shrink-0 gap-2 px-5 ${hasWhoFilter ? "rounded-r-none pr-3" : ""}`}>
              {label} <ChevronDown className="h-4 w-4" />
            </Chip>
          </SheetTrigger>
        </ClearableQuickFilterChip>
        <SheetContent side="bottom" className="flex h-[92dvh] flex-col gap-0 rounded-t-3xl bg-white p-0">
          <div className="shrink-0 border-b bg-white px-5 py-4">
            <SheetTitle>Возраст</SheetTitle>
            <p className="mt-1 text-sm text-muted-foreground">Выберите один или несколько</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {panel}
          </div>
          <div className="shrink-0 border-t bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-3">
              <MobileOverlayResetAction disabled={!hasWhoFilter} onClick={() => clearWho(false)} />
              <div className="min-w-0 flex-1" />
              <MobileOverlayPrimaryAction onClick={() => setOpen(false)}>
                Показать
              </MobileOverlayPrimaryAction>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ClearableQuickFilterChip active={hasWhoFilter} clearLabel="Сбросить возраст и профиль" onClear={clearWho}>
        <PopoverTrigger asChild>
          <Chip
            active={hasWhoFilter}
            className={`h-11 shrink-0 gap-2 px-5 ${hasWhoFilter ? "rounded-r-none pr-3" : ""}`}
          >
            {label} <ChevronDown className="h-4 w-4" />
          </Chip>
        </PopoverTrigger>
      </ClearableQuickFilterChip>
      <PopoverContent align="start" className="w-[min(95vw,440px)] p-0">
        {panel}
      </PopoverContent>
    </Popover>
  );
}
