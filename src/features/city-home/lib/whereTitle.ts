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
  return `${["Куда сходить", companions(personas, selectedIds), cityPhrase].filter(Boolean).join(" ")}${when}`;
}
