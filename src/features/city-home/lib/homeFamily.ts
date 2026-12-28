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

const DATIVE_EXCEPTIONS: Record<string, string> = { Лев: "Льву", Павел: "Павлу", Пётр: "Петру", Петр: "Петру", Любовь: "Любови" };

/** «Степан» → «Степану», «Соня» → «Соне». Пол ребёнка не хранится, поэтому только по окончанию; прочее — как есть. */
function dativeName(name: string): string {
  if (DATIVE_EXCEPTIONS[name]) return DATIVE_EXCEPTIONS[name];
  if (/ия$/i.test(name)) return `${name.slice(0, -1)}и`;
  if (/[ая]$/i.test(name)) return `${name.slice(0, -1)}е`;
  if (/[йь]$/i.test(name)) return `${name.slice(0, -1)}ю`;
  return /[бвгджзклмнпрстфхцчшщ]$/i.test(name) ? `${name}у` : name;
}

export type UpcomingBirthday = { title: string; girl: boolean; dismissKey: string };

/** The profile keeps no sex, so the picture follows the name: «Соня», «Любовь» are girls; «Илья», «Саша» are not. */
const BOY_OR_EITHER = new Set(["илья", "никита", "саша", "женя", "миша", "дима", "коля", "ваня", "петя", "гриша", "паша", "лёша", "леша", "серёжа", "сережа", "костя", "витя", "толя", "юра", "слава", "сеня", "тёма", "тема", "федя", "вася", "боря", "гена", "лёня", "леня", "стёпа", "степа", "рома", "вова", "андрюша", "данила", "савва", "лука", "фома", "кузьма"]);
const GIRL_CONSONANT = new Set(["любовь", "николь", "элис", "мишель", "адель", "нинель", "асель", "айгуль", "гузель", "рахиль", "эстер", "элизабет", "кэтрин", "ясмин", "мэрилин", "ирен", "инес"]);

export function looksLikeGirl(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return GIRL_CONSONANT.has(lower) || (/[ая]$/.test(lower) && !BOY_OR_EITHER.has(lower));
}

/** «Соне в феврале 7 лет» — ближайший день рождения ребёнка. Только по настоящим датам рождения. */
export function upcomingBirthday(personas: readonly FamilyPersona[], now: Date): UpcomingBirthday | null {
  const candidates = personas.flatMap((persona) => {
    const birth = persona.kind === "child" && persona.birthDate ? /^(\d{4})-(\d{2})-(\d{2})/.exec(persona.birthDate) : null;
    if (!birth) return [];
    const month = Number(birth[2]) - 1;
    const day = Number(birth[3]);
    const passed = month < now.getMonth() || (month === now.getMonth() && day < now.getDate());
    const next = new Date(now.getFullYear() + (passed ? 1 : 0), month, day);
    const age = next.getFullYear() - Number(birth[1]);
    if (age < 1) return [];
    const title = `${dativeName(personaName(persona))} в ${MONTHS_PREPOSITIONAL[month]} ${years(age)}`;
    return [{ time: next.getTime(), title, girl: looksLikeGirl(personaName(persona)), dismissKey: `mamago:homeBirthdayDismissed:${persona.id}:${next.getFullYear()}` }];
  });
  const nearest = candidates.sort((a, b) => a.time - b.time)[0];
  return nearest ? { title: nearest.title, girl: nearest.girl, dismissKey: nearest.dismissKey } : null;
}
