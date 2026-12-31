import type { FamilyPersona } from "@/lib/family/familyPersonaTypes";
import { personaName } from "./homeFamily";

/** Женские имена на согласную и «ь» не склоняются: «с Николь». */
const UNCHANGED = new Set(["николь", "элис", "мишель", "адель", "нинель", "асель", "айгуль", "гузель", "рахиль", "эстер", "элизабет", "кэтрин", "ясмин", "мэрилин", "ирен", "инес"]);
const IRREGULAR: Record<string, string> = { лев: "Львом", павел: "Павлом", пётр: "Петром", петр: "Петром", илья: "Ильёй", любовь: "Любовью" };

/** Имя в творительном падеже («со Степаном»). Что склонить нельзя, остаётся как есть. */
export function instrumentalName(name: string): string {
  const lower = name.toLowerCase();
  if (IRREGULAR[lower]) return IRREGULAR[lower];
  if (UNCHANGED.has(lower) || !/^[а-яё-]+$/.test(lower)) return name;
  const stem = name.slice(0, -1);
  if (/[жшщчц]а$/.test(lower)) return `${stem}ей`;
  if (lower.endsWith("а")) return `${stem}ой`;
  if (lower.endsWith("я")) return `${stem}ей`;
  if (/[йь]$/.test(lower)) return `${stem}ем`;
  if (/[бвгдзклмнпрстфх]$/.test(lower)) return `${name}ом`;
  if (/[жшщчц]$/.test(lower)) return `${name}ем`;
  return name;
}

/** С кем идём: «Все» — «с ребёнком», один-двое (кроме себя) — по именам, больше — «всей семьёй». */
function companions(personas: readonly FamilyPersona[], selectedIds: readonly string[]): string {
  const selected = personas.filter((p) => selectedIds.includes(p.id));
  if (!selected.length) return "с ребёнком";
  if (selected.every((p) => p.kind === "adult")) return "";
  // Первый взрослый — сам пользователь: «куда сходить с собой» не пишем.
  const self = personas.find((p) => p.kind === "adult")?.id;
  const others = selected.filter((p) => p.id !== self);
  if (others.length > 2) return "всей семьёй";
  const names = others.map((p) => {
    const name = personaName(p);
    return name === "Ребёнок" ? "ребёнком" : instrumentalName(name);
  });
  if (!names.length) return "";
  const preposition = /^([сзшж][бвгджзклмнпрстфхцчшщ]|льв)/i.test(names[0]!) ? "со" : "с";
  return `${preposition} ${names.join(" и ")}`;
}

/** «Куда сходить со Степаном в Минске сегодня»; `when` начинается с пробела или пуст. */
export function whereToGoTitle(
  personas: readonly FamilyPersona[], selectedIds: readonly string[], cityPhrase: string, when = "",
): string {
  const selected = personas.filter((p) => selectedIds.includes(p.id));
  const adultsOnly = selected.length > 0 && selected.every((p) => p.kind === "adult");
  return `${["Куда сходить", companions(personas, selectedIds), cityPhrase, adultsOnly && "без детей"].filter(Boolean).join(" ")}${when}`;
}

const IRREGULAR_GENITIVE: Record<string, string> = { лев: "Льва", павел: "Павла", пётр: "Петра", петр: "Петра", любовь: "Любови" };

/** Имя в родительном падеже («для Степана»). Что склонить нельзя, остаётся как есть. */
export function genitiveName(name: string): string {
  const lower = name.toLowerCase();
  if (IRREGULAR_GENITIVE[lower]) return IRREGULAR_GENITIVE[lower];
  if (UNCHANGED.has(lower) || !/^[а-яё-]+$/.test(lower)) return name;
  const stem = name.slice(0, -1);
  if (/[гкхжшщч]а$/.test(lower) || lower.endsWith("я")) return `${stem}и`;
  if (lower.endsWith("а")) return `${stem}ы`;
  if (/[йь]$/.test(lower)) return `${stem}я`;
  if (/[бвгдзклмнпрстфхжшщчц]$/.test(lower)) return `${name}а`;
  return name;
}

/** «Занятия для Степана в Минске». null — никто, кроме себя, не выбран: заголовок остаётся общим. */
export function forWhomTitle(
  what: string, personas: readonly FamilyPersona[], selectedIds: readonly string[], cityPhrase: string,
): string | null {
  const self = personas.find((p) => p.kind === "adult")?.id;
  const others = personas.filter((p) => selectedIds.includes(p.id) && p.id !== self);
  if (!others.length) return null;
  const whom = others.length > 2 ? "всей семьи" : others.map((p) => {
    const name = personaName(p);
    return name === "Ребёнок" ? "ребёнка" : genitiveName(name);
  }).join(" и ");
  return `${what} для ${whom} ${cityPhrase}`;
}
