import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";

/** Circle colours of family members, in row order. */
export const PERSONA_TINTS = [
  { background: "#DBE8DC", color: "#245239" },
  { background: "#FFE0C9", color: "#A84A22" },
  { background: "#D3E4E6", color: "#1D4552" },
  { background: "#F7E3B0", color: "#6B4A08" },
] as const;

export function personaName(persona: FamilyPersona): string {
  return persona.displayName.trim().split(/\s+/)[0] || (persona.kind === "child" ? "Ребёнок" : "Я");
}

const MONTHS_PREPOSITIONAL = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];

function years(age: number): string {
  const tens = age % 100;
  const ones = age % 10;
  if (tens >= 11 && tens <= 14) return `${age} лет`;
  return `${age} ${ones === 1 ? "год" : ones >= 2 && ones <= 4 ? "года" : "лет"}`;
}

export type UpcomingBirthday = { childId: string; title: string; dismissKey: string };

/** The nearest child birthday in this month or the next two. Only real birth dates are used. */
export function upcomingBirthday(personas: readonly FamilyPersona[], now: Date): UpcomingBirthday | null {
  const candidates = personas.flatMap((persona) => {
    const birth = persona.kind === "child" && persona.birthDate ? /^(\d{4})-(\d{2})/.exec(persona.birthDate) : null;
    if (!birth) return [];
    const month = Number(birth[2]) - 1;
    const ahead = (month - now.getMonth() + 12) % 12;
    if (ahead > 2) return [];
    const year = now.getFullYear() + (month < now.getMonth() ? 1 : 0);
    const age = year - Number(birth[1]);
    if (age < 1) return [];
    const name = personaName(persona);
    const title = ahead === 0
      ? `${name}: день рождения в ${MONTHS_PREPOSITIONAL[month]}`
      : `${name}: ${years(age)} в ${MONTHS_PREPOSITIONAL[month]}`;
    return [{ ahead, childId: persona.id, title, dismissKey: `mamago:homeBirthdayDismissed:${persona.id}:${year}` }];
  });
  const nearest = candidates.sort((a, b) => a.ahead - b.ahead)[0];
  return nearest ? { childId: nearest.childId, title: nearest.title, dismissKey: nearest.dismissKey } : null;
}
