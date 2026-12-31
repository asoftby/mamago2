import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/server";
import { childScopeFor } from "@/server/family/familyAccess";
import { buildPersonas } from "@/lib/family/buildPersonas";
import { normalizeSelectedPersonas, parseSelectedPersonas, SELECTED_PERSONAS_COOKIE } from "@/lib/family/selectedPersonas";
import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";

export type InitialFamily = { personas: FamilyPersona[]; selectedPersonaIds: string[] };

/** Круги «Для кого» и выбор из cookie — чтобы главная не ждала запросов из браузера. */
export async function loadHomeFamily(user: CurrentUser): Promise<InitialFamily> {
  const [children, store] = await Promise.all([
    prisma.child.findMany({
      where: await childScopeFor(user.id),
      select: { id: true, name: true, birthDate: true },
      orderBy: { createdAt: "desc" },
    }),
    cookies(),
  ]);
  const personas = buildPersonas(user, children.map((child) => ({ ...child, birthDate: child.birthDate?.toISOString() ?? null })));
  const stored = parseSelectedPersonas(store.get(SELECTED_PERSONAS_COOKIE)?.value);
  return { personas, selectedPersonaIds: normalizeSelectedPersonas(stored, personas, user.id) };
}
