"use client";

import Link from "next/link";
import { Suspense, lazy, useCallback, useState } from "react";
import { CheckIcon, PencilIcon, PlusIcon, UsersIcon } from "@/components/icons/solar";
import type { FamilyMemberKind } from "@/components/family/FamilyMemberSheet";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { cn } from "@/lib/utils";
import { PERSONA_TINTS, personaName } from "../lib/homeFamily";

/* Both dialogs are rarely opened, so their code loads on the first click. */
const DefaultAuthModal = lazy(() => import("@/components/auth/DefaultAuthModal").then((m) => ({ default: m.DefaultAuthModal })));
const FamilyMemberSheet = lazy(() => import("@/components/family/FamilyMemberSheet").then((m) => ({ default: m.FamilyMemberSheet })));

const ITEM = "flex shrink-0 flex-col items-center gap-2.5 rounded-2xl text-[15px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
const CIRCLE = "flex h-[60px] w-[60px] items-center justify-center overflow-hidden rounded-full text-[25px] font-semibold";
const SELECTED = "shadow-[0_0_0_3px_#fff,0_0_0_6px_#EF8759]";

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ITEM}>
      <span className={cn(CIRCLE, "border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]")}>
        <PlusIcon className="h-6 w-6" />
      </span>
      {label}
    </button>
  );
}

/**
 * «Для кого ищем»: the family as circles. The selection is the one shared with filters
 * (FamilyPersonaContext); nothing selected means everyone.
 */
export function HomeWhoRow({ citySlug, onSelect, customAge = false }: {
  citySlug: string;
  /** Replaces the plain selection where it also drives filters. */
  onSelect?: (ids: string[]) => void;
  /** An age chosen by hand: «Все» is not marked then. */
  customAge?: boolean;
}) {
  const family = useFamilyPersona();
  const [dialog, setDialog] = useState<null | "auth" | { kind: FamilyMemberKind; personId?: string }>(null);
  const [editing, setEditing] = useState(false);
  // Окно входа после первого открытия не убираем из дерева, иначе оно исчезнет без анимации.
  const [authAsked, setAuthAsked] = useState(false);
  const closeDialog = useCallback(() => setDialog(null), []);
  if (!family || family.loading) return <div className="h-[93px]" aria-hidden />;

  const guest = !family.menuUser;
  const personas = family.personas;
  const selected = family.selectedPersonaIds;
  const hasChild = personas.some((p) => p.kind === "child");
  const hasAdult = personas.some((p) => p.kind === "adult");
  const canEdit = personas.length > 0;
  const editMode = editing && canEdit;
  const select = onSelect ?? family.setSelectedPersonaIds;
  const toggle = (id: string) => select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const everyone = !selected.length && !customAge;

  return (
    <>
      <div role="group" aria-label="Для кого ищем" className="no-scrollbar -mx-6 flex gap-4 overflow-x-auto pl-[30px] pr-6 py-[7px] [scrollbar-width:none] lg:mx-0 lg:gap-6 lg:px-[7px]">
        {personas.length > 1 && !editMode && (
          <button type="button" aria-pressed={everyone} onClick={() => select([])}
            className={cn(ITEM, everyone && "text-[#A84A22]")}>
            <span className={cn(CIRCLE, "bg-[#F6F1E9] text-[#141210]", everyone && SELECTED)}>
              <UsersIcon className="h-[30px] w-[30px]" />
            </span>
            Все
          </button>
        )}
        {personas.map((persona, index) => {
          const name = personaName(persona);
          const on = !editMode && selected.includes(persona.id);
          // Взрослый из аккаунта правится в профиле: тот же карандаш ведёт сразу в его форму.
          const inProfile = editMode && !guest && persona.kind === "adult";
          const editable = editMode && !inProfile;
          const face = (
            <>
              <span className="relative">
              <span className={cn(CIRCLE, on && SELECTED)} style={PERSONA_TINTS[index % PERSONA_TINTS.length]}>
                {persona.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={persona.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  name.charAt(0).toUpperCase()
                )}
              </span>
              {editMode && (
                <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-[#CFC8BF] bg-white text-[#141210]">
                  <PencilIcon className="h-4 w-4" />
                </span>
              )}
              </span>
              {name}
            </>
          );
          if (inProfile) {
            return <Link key={persona.id} href="/me/profile?edit=me" className={ITEM} aria-label={`Изменить: ${name}`}>{face}</Link>;
          }
          if (editable) {
            return (
              <button key={persona.id} type="button" className={ITEM} aria-label={`Изменить: ${name}`}
                onClick={() => setDialog({ kind: persona.kind === "child" ? "kid" : "me", personId: persona.id })}>
                {face}
              </button>
            );
          }
          return personas.length === 1 && !guest ? (
            <Link key={persona.id} href="/me" className={ITEM} aria-label={`${name}: профиль`}>{face}</Link>
          ) : (
            <button key={persona.id} type="button" aria-pressed={on} onClick={() => toggle(persona.id)} className={cn(ITEM, on && "text-[#A84A22]")}>
              {face}
            </button>
          );
        })}
        <AddButton label={hasChild ? "Ещё" : "Ребёнок"} onClick={() => setDialog({ kind: "kid" })} />
        {guest && !hasAdult && <AddButton label="Я" onClick={() => setDialog({ kind: "me" })} />}
        {canEdit && (
          <button type="button" onClick={() => setEditing(!editMode)} className={ITEM}>
            <span className={cn(CIRCLE, "bg-[#F6F1E9] text-[#141210]")}>
              {editMode ? <CheckIcon className="h-6 w-6" /> : <PencilIcon className="h-6 w-6" />}
            </span>
            {editMode ? "Готово" : "Изменить"}
          </button>
        )}
      </div>
      {canEdit && guest && (
        <p className="flex flex-wrap items-center justify-center gap-x-4 text-[14px] lg:justify-start text-[#6F675F]">
          <span>Семья сохранена только на этом устройстве.</span>
          <button type="button" onClick={() => { setAuthAsked(true); setDialog("auth"); }} className="min-h-11 font-medium text-[#A84A22] underline-offset-4 hover:underline">
            Сохранить
          </button>
        </p>
      )}
      <Suspense fallback={null}>
        {authAsked && (
          <DefaultAuthModal open={dialog === "auth"} onOpenChange={(open) => !open && setDialog(null)} nextHref={`/${citySlug}`}
            title="Сохранить данные" subtitle="Сейчас они только на этом устройстве. Войдите, и ничего не потеряется." />
        )}
        {dialog && dialog !== "auth" && (
          <FamilyMemberSheet key={dialog.personId ?? dialog.kind} {...dialog} guest={guest} addLabel="Показать, что подходит" onClose={closeDialog} />
        )}
      </Suspense>
    </>
  );
}
