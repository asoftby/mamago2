import type { FamilyPersona } from "./familyPersonaTypes";
import { buildChildPersonas } from "./buildChildPersonas";
import { SELF_LABEL } from "./selfLabel";

/**
 * Семья гостя: живёт только в этом браузере и после входа переносится в аккаунт.
 * Единственное место, которое читает и пишет эти данные.
 */
export const GUEST_FAMILY_KEY = "mamago:guestFamily";
export const GUEST_ADULT_ID = "guest-me";

export type GuestKid = { id: string; name: string; birthYear: number; birthMonth: number; interests?: string[] };
export type GuestMe = { name: string; preferenceSignalIds: string[] };
export type GuestFamily = { kids: GuestKid[]; me: GuestMe | null };

const EMPTY: GuestFamily = { kids: [], me: null };

export function readGuestFamily(): GuestFamily {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_FAMILY_KEY) ?? "null") as Partial<GuestFamily> | null;
    if (!raw) return EMPTY;
    return { kids: Array.isArray(raw.kids) ? raw.kids : [], me: raw.me ?? null };
  } catch {
    return EMPTY;
  }
}

/** `false` — браузер не дал сохранить (приватный режим, нет места). */
export function writeGuestFamily(family: GuestFamily): boolean {
  try {
    if (!family.kids.length && !family.me) localStorage.removeItem(GUEST_FAMILY_KEY);
    else localStorage.setItem(GUEST_FAMILY_KEY, JSON.stringify(family));
    return true;
  } catch {
    return false;
  }
}

/** Год рождения по полным годам и месяцу рождения (1–12). В месяц рождения возраст уже исполнился. */
export function birthYearFor(age: number, birthMonth: number, now: Date): number {
  return now.getFullYear() - age - (birthMonth > now.getMonth() + 1 ? 1 : 0);
}

function kidBirthDate(kid: GuestKid): string {
  return `${kid.birthYear}-${String(kid.birthMonth).padStart(2, "0")}-01`;
}

export function guestPersonas({ kids, me }: GuestFamily): FamilyPersona[] {
  const adult: FamilyPersona[] = me
    ? [{ id: GUEST_ADULT_ID, kind: "adult", displayName: me.name || SELF_LABEL, preferenceSignalIds: me.preferenceSignalIds }]
    : [];
  return [...adult, ...buildChildPersonas(kids.map((kid) => ({ id: kid.id, name: kid.name, birthDate: kidBirthDate(kid) })))];
}

type ExistingChild = { name: string | null; birthDate?: string | null };

/** Тот же ребёнок уже есть в аккаунте: совпали имя, год и месяц рождения. */
export function isSameChild(kid: GuestKid, child: ExistingChild): boolean {
  return (child.name?.trim().toLowerCase() ?? "") === kid.name.trim().toLowerCase()
    && child.birthDate?.slice(0, 7) === kidBirthDate(kid).slice(0, 7);
}

async function send(url: string, method: "POST" | "PATCH", body: unknown): Promise<boolean> {
  const response = await fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.ok;
}

async function transfer(
  existing: readonly ExistingChild[],
  account: { displayName?: string | null; preferenceSignalIds?: unknown },
): Promise<void> {
  for (const kid of readGuestFamily().kids) {
    const done = existing.some((child) => isSameChild(kid, child)) || await send("/api/children", "POST", {
      name: kid.name,
      birthPrecision: "MONTH",
      birthYear: kid.birthYear,
      birthMonth: kid.birthMonth,
      systemInterests: kid.interests ?? [],
      customInterests: [],
    });
    // Удаляем по одному: при сбое на сервере несохранённое остаётся и переносится в следующий раз.
    if (done) {
      const family = readGuestFamily();
      writeGuestFamily({ ...family, kids: family.kids.filter((x) => x.id !== kid.id) });
    }
  }

  const { me } = readGuestFamily();
  if (!me) return;
  // Заполненный профиль не перезаписываем.
  const update: Record<string, unknown> = {};
  if (me.name && !account.displayName?.trim()) update.displayName = me.name;
  const hasPreferences = Array.isArray(account.preferenceSignalIds) && account.preferenceSignalIds.length > 0;
  if (me.preferenceSignalIds.length && !hasPreferences) update.preferenceSignalIds = me.preferenceSignalIds;
  if (!Object.keys(update).length || await send("/api/auth/me", "PATCH", update)) {
    writeGuestFamily({ ...readGuestFamily(), me: null });
  }
}

let running: Promise<void> | null = null;

/** После входа. Параллельные вызовы ждут один перенос, чтобы не создать дублей. */
export function transferGuestFamily(...args: Parameters<typeof transfer>): Promise<void> {
  running ??= transfer(...args).finally(() => { running = null; });
  return running;
}
