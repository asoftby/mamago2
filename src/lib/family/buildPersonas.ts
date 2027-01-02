import type { AccountMenuUser } from "@/lib/account/types";
import type { FamilyPersona } from "./familyPersonaTypes";
import { buildChildPersonas, type FamilyChildRow } from "./buildChildPersonas";
import { SELF_LABEL } from "./selfLabel";

export type PersonaUser = Pick<AccountMenuUser, "id" | "email" | "displayName" | "avatarUrl" | "familyRole" |
  "ageBandLabel" | "preferenceSummary" | "leisureFormatSummary" | "preferenceSignalIds" | "leisureFormatSignalId">;

/** Семья вошедшего: взрослый первым, затем дети. Общее для сервера и браузера. */
export function buildPersonas(me: PersonaUser, children: FamilyChildRow[]): FamilyPersona[] {
  const adult: FamilyPersona = {
    id: me.id,
    kind: "adult",
    displayName: me.displayName?.trim() || me.email?.split("@")[0] || SELF_LABEL,
    avatarUrl: me.avatarUrl ?? null,
    familyRole: me.familyRole ?? null,
    ageBandLabel: me.ageBandLabel ?? null,
    preferenceSummary: me.preferenceSummary ?? null,
    leisureFormatSummary: me.leisureFormatSummary ?? null,
    preferenceSignalIds: Array.isArray(me.preferenceSignalIds) ? me.preferenceSignalIds : [],
    leisureFormatSignalId:
      typeof me.leisureFormatSignalId === "string" ? me.leisureFormatSignalId : null,
    isProfileComplete: !!me.displayName?.trim(),
  };
  return [adult, ...buildChildPersonas(children)];
}
