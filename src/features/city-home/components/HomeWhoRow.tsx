"use client";

import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";
import Link from "next/link";
import { Suspense, lazy, useCallback, useState } from "react";
import { CheckIcon, PencilIcon, PlusIcon, UsersIcon } from "@/components/icons/solar";
import type { FamilyMemberKind } from "@/components/family/FamilyMemberSheet";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { PersonCircle, personItemClass } from "@/components/family/PersonCircle";
import { personaName } from "../lib/homeFamily";
import { SELF_LABEL } from "@/lib/family/selfLabel";

/* Both dialogs are rarely opened, so their code loads on the first click. */
const DefaultAuthModal = lazy(() => import("@/components/auth/DefaultAuthModal").then((m) => ({ default: m.DefaultAuthModal })));
const FamilyMemberSheet = lazy(() => import("@/components/family/FamilyMemberSheet").then((m) => ({ default: m.FamilyMemberSheet })));

const ITEM = personItemClass("md");

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ITEM}>
      <PersonCircle className="border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]">
        <PlusIcon className="h-5 w-5" />
      </PersonCircle>
      {label}
    </button>
  );
}

/**
 * «Для кого ищем»: the family as circles. The selection is the one shared with filters
 * (FamilyPersonaContext); nothing selected means everyone.
 */
export function HomeWhoRow({ citySlug, onSelect, customAge = false, initial }: {
  citySlug: string;
  /** Replaces the plain selection where it also drives filters. */
  onSelect?: (ids: string[]) => void;
  /** An age chosen by hand: «Все» is not marked then. */
  customAge?: boolean;
  /** Семья с сервера: круги видны сразу, пока браузер загружает свою копию. */
  initial?: { personas: FamilyPersona[]; selectedPersonaIds: string[] } | null;
}) {
  const family = useFamilyPersona();
  const [dialog, setDialog] = useState<null | "auth" | { kind: FamilyMemberKind; personId?: string }>(null);
  const [editing, setEditing] = useState(false);
  // Окно входа после первого открытия не убираем из дерева, иначе оно исчезнет без анимации.
  const [authAsked, setAuthAsked] = useState(false);
  const closeDialog = useCallback(() => setDialog(null), []);
  const ready = Boolean(family && !family.loading);
  const source = ready ? family : initial;
  if (!family || !source) return <div className="h-[84px]" aria-hidden />;

  const guest = ready && !family.menuUser;
  const personas = source.personas;
  const selected = source.selectedPersonaIds;
  const hasChild = personas.some((p) => p.kind === "child");
  const hasAdult = personas.some((p) => p.kind === "adult");
  const canEdit = personas.length > 0;
  const editMode = editing && canEdit;
  const select = onSelect ?? family.setSelectedPersonaIds;
  const toggle = (id: string) => select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const everyone = !selected.length && !customAge;

  return (
    <>
      <div role="group" aria-label="Для кого ищем" inert={!ready} className="no-scrollbar -mx-6 flex gap-4 overflow-x-auto pl-[30px] pr-6 py-[7px] [scrollbar-width:none] lg:mx-0 lg:gap-6 lg:px-[7px]">
        {personas.length > 1 && !editMode && (
          <button type="button" aria-pressed={everyone} onClick={() => select([])}
            className={personItemClass("md", everyone)}>
            <PersonCircle selected={everyone} className="bg-[#F6F1E9] text-[#141210]">
              <UsersIcon className="h-[26px] w-[26px]" />
            </PersonCircle>
            Все
          </button>
        )}
        {personas.map((persona, index) => {
          const realName = personaName(persona);
          // Себя не называем по нику: подпись «Вы», буква в кружке — от имени.
          const name = persona.kind === "adult" ? SELF_LABEL : realName;
          const on = !editMode && selected.includes(persona.id);
          // Взрослый из аккаунта правится в профиле: тот же карандаш ведёт сразу в его форму.
          const inProfile = editMode && !guest && persona.kind === "adult";
          const editable = editMode && !inProfile;
          const face = (
            <>
              <span className="relative">
              <PersonCircle tint={index} selected={on} avatarUrl={persona.avatarUrl}>
                {realName.charAt(0).toUpperCase()}
              </PersonCircle>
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
            <button key={persona.id} type="button" aria-pressed={on} onClick={() => toggle(persona.id)} className={personItemClass("md", on)}>
              {face}
            </button>
          );
        })}
        <AddButton label={hasChild ? "Ещё" : "Ребёнок"} onClick={() => setDialog({ kind: "kid" })} />
        {guest && !hasAdult && <AddButton label="Себя" onClick={() => setDialog({ kind: "me" })} />}
        {canEdit && (
          <button type="button" onClick={() => setEditing(!editMode)} className={ITEM}>
            <PersonCircle className="bg-[#F6F1E9] text-[#141210]">
              {editMode ? <CheckIcon className="h-5 w-5" /> : <PencilIcon className="h-5 w-5" />}
            </PersonCircle>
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
