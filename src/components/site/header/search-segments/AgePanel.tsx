"use client";

import { SELF_LABEL } from "@/lib/family/selfLabel";
import { useMemo } from "react";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";
import { AGE_GROUPS } from "@/features/filters/age/ageGroups";
import type { DiscoveryFilters } from "@/features/filters/discovery/filters.store";
import { ageYearsFromBirthDate } from "@/lib/family/ageYearsFromBirthDate";
import type { FamilyAgeMode } from "@/lib/family/familyAgeMode";

interface AgePanelProps {
  onClose: () => void;
  applied: DiscoveryFilters;
  actions: { setDraft: (patch: Partial<DiscoveryFilters>) => void };
  selectedChildIds?: string[];
  availableChildren?: Array<{ id: string; name: string; birthDate?: string }>;
  onToggleChild?: (childId: string) => void;
  /** Основной взрослый (личный аккаунт) — чип «Для …»; birthDate для порядка чипов по возрасту */
  primaryAdult?: { id: string; displayName: string; birthDate?: string; isProfileComplete?: boolean } | null;
  adultSelected?: boolean;
  onToggleAdult?: () => void;
  /**
   * derived — выбраны персоны: возраст только производный, чипы не кликаются.
   * manual — возраст независимый fallback.
   * free — свободный поиск: возраст можно выбрать вручную.
   */
  ageMode?: FamilyAgeMode;
  autoAgeValues?: string[];
  /** Optional availability filter; header without it retains all existing groups. */
  availableAgeValues?: string[] | null;
  /** Без карточки, рамки и заголовка — внутри моб. аккордеона */
  embedded?: boolean;
  /** Окно фильтров даёт свой заголовок, отступы и вид кнопок. */
  chipClass?: (active: boolean) => string;
  /** Лимит 3 персоны: нельзя добавить новую, пока не снять выбор с другой */
  personaPickAtLimit?: boolean;
  /** Режим «Свободный поиск» (никого не выбрано) */
  whoFreeMode?: boolean;
  /** «Свободный поиск»: сброс персон и возраста; дальше возраст можно выбрать вручную */
  onSelectEveryone?: () => void;
  /** Выбранные ID персон (взрослые + дети) из FamilyPersonaContext */
  selectedPersonaIds?: string[];
}

export function AgePanel({
  applied,
  actions,
  selectedChildIds = [],
  availableChildren = [],
  onToggleChild,
  primaryAdult = null,
  adultSelected = false,
  onToggleAdult,
  ageMode = "manual",
  autoAgeValues = [],
  availableAgeValues = null,
  embedded = false,
  chipClass,
  personaPickAtLimit = false,
  whoFreeMode = false,
  onSelectEveryone,
  selectedPersonaIds = [],
}: AgePanelProps) {
  /** Только при выбранных детях-персонах возраст производный и чипы заблокированы. */
  const ageReadOnly = ageMode === "derived";

  const handleAgeToggle = (ageValue: string) => {
    if (ageReadOnly) return;
    const currentAges = applied.age ?? [];
    let newAges: string[];

    if (currentAges.includes(ageValue)) {
      newAges = currentAges.filter((age: string) => age !== ageValue);
    } else {
      newAges = [...currentAges, ageValue];
    }

    actions.setDraft({ age: newAges });
  };

  const autoAgeSet = new Set(autoAgeValues);
  const items: ChipItem[] = AGE_GROUPS.filter(group => availableAgeValues == null || availableAgeValues.includes(group.value) || applied.age.includes(group.value)).map((ageGroup) => {
    const active = applied.age.includes(ageGroup.value);
    const isAuto = active && autoAgeSet.has(ageGroup.value);
    const readOnly = ageReadOnly;
    return {
      id: ageGroup.value,
      label: ageGroup.label,
      active,
      disabled: readOnly,
      className: chipClass
        ? chipClass(active)
        : isAuto
        ? "ring-1 ring-[#EF8759]/30 bg-[#EF8759]/8 text-neutral-800 border-gray-200/80"
        : undefined,
      onClick: () => handleAgeToggle(ageGroup.value),
    };
  });

  /** Основной взрослый (личный аккаунт) — как в «Мой план»: всегда чип «Я». */
  const showAdultChip = !!primaryAdult && !!onToggleAdult;

  const showChildrenBlock = (availableChildren.length > 0 && !!onToggleChild) || showAdultChip;

  const idleChipClass = embedded
    ? "border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
    : "border-gray-200 bg-gray-100 text-gray-900 hover:bg-gray-50";
  const idleChipDisabledHover = embedded ? "hover:bg-white" : "hover:bg-gray-100";

  type PersonaChipRow =
    | { kind: "adult" }
    | { kind: "child"; child: (typeof availableChildren)[number] };

  const personaChipsOrder = useMemo((): PersonaChipRow[] => {
    const adultRow = showAdultChip && primaryAdult ? [{ kind: "adult" as const }] : [];
    const childRows = availableChildren.map((child) => ({ kind: "child" as const, child }));
    const rows = [...adultRow, ...childRows];
    
    rows.sort((a, b) => {
      const birthA =
        a.kind === "adult" ? primaryAdult?.birthDate : a.child.birthDate;
      const birthB =
        b.kind === "adult" ? primaryAdult?.birthDate : b.child.birthDate;
      const ya = ageYearsFromBirthDate(birthA);
      const yb = ageYearsFromBirthDate(birthB);
      if (ya !== yb) return ya - yb;
      const idA = a.kind === "adult" ? primaryAdult!.id : a.child.id;
      const idB = b.kind === "adult" ? primaryAdult!.id : b.child.id;
      return idA.localeCompare(idB);
    });
    return rows;
  }, [availableChildren, primaryAdult, showAdultChip]);

  const childrenChips = showChildrenBlock ? (
    <div className="mb-4 space-y-2">
      {chipClass ? null : <h3 className="text-sm font-medium text-gray-900">Для кого?</h3>}
      <div
        className="flex max-w-full flex-wrap items-center gap-2"
        role="group"
        aria-label="Выбор семьи"
      >
        {personaChipsOrder.map((row) => {
          if (row.kind === "adult") {
            if (!primaryAdult) return null;
            // Use selectedPersonaIds if available, fallback to adultSelected
            const isSelected = selectedPersonaIds.length > 0 
              ? selectedPersonaIds.includes(primaryAdult.id)
              : adultSelected;
            const isActive = !whoFreeMode && isSelected;
            return (
              <button
                key={`adult-${primaryAdult.id}`}
                type="button"
                onClick={onToggleAdult}
                disabled={personaPickAtLimit && !isSelected}
                aria-pressed={isActive}
                className={chipClass ? `${chipClass(isActive)} disabled:opacity-45` : [
                  "inline-flex max-w-full shrink-0 items-center justify-center rounded-full border px-5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "border-transparent bg-[#F8C4B4] text-gray-900"
                    : idleChipClass,
                  personaPickAtLimit && !isSelected
                    ? `cursor-not-allowed opacity-45 ${idleChipDisabledHover}`
                    : "",
                ].join(" ")}
              >
                {SELF_LABEL}
              </button>
            );
          }
          const { child } = row;
          // Use selectedPersonaIds if available, fallback to selectedChildIds
          const inSelection = selectedPersonaIds.length > 0
            ? selectedPersonaIds.includes(child.id)
            : selectedChildIds.includes(child.id);
          const isActive = !whoFreeMode && inSelection;
          const pickBlocked = personaPickAtLimit && !inSelection;
          return (
            <button
              key={`child-${child.id}`}
              type="button"
              onClick={() => onToggleChild?.(child.id)}
              disabled={pickBlocked}
              aria-pressed={isActive}
              className={chipClass ? `${chipClass(isActive)} disabled:opacity-45` : [
                "inline-flex max-w-full shrink-0 items-center justify-center rounded-full border px-5 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "border-transparent bg-[#F8C4B4] text-gray-900"
                  : idleChipClass,
                pickBlocked ? `cursor-not-allowed opacity-45 ${idleChipDisabledHover}` : "",
              ].join(" ")}
            >
              {child.name}
            </button>
          );
        })}
        {onSelectEveryone ? (
          <button
            type="button"
            onClick={onSelectEveryone}
            aria-pressed={whoFreeMode}
            className={chipClass ? chipClass(whoFreeMode) : [
              "inline-flex max-w-full shrink-0 items-center justify-center rounded-full border px-5 py-2.5 text-sm font-medium transition-colors",
              whoFreeMode
                ? "border-transparent bg-[#F8C4B4] text-gray-900"
                : idleChipClass,
            ].join(" ")}
          >
            Свободный поиск
          </button>
        ) : null}
      </div>
    </div>
  ) : null;

  const chips = (
    <>
      {childrenChips}
      {items.length ? (
        <>
          {chipClass ? null : <h3 className="mb-3 text-sm font-medium text-gray-900">Возраст детей</h3>}
          <ChipsRow layout="masonry" aria-label="Возраст детей" items={items} />
        </>
      ) : null}
    </>
  );

  if (chipClass) return <div>{chips}</div>;

  if (embedded) {
    return (
      <div className="p-[15px]">
        {chips}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg">
      <div className="p-4 sm:p-6">
        {chips}
      </div>
    </div>
  );
}
