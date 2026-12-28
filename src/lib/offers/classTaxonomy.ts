import { AGE_RANGES } from "@/features/age/ageRanges";

/** Списки разделов занятий, по которым родители фильтруют каталог. Значения хранятся подписями. */
/** Ключи — slug раздела занятий без префикса `class-`. */
export const CLASS_LANGUAGE_SECTION = "languages";
export const CLASS_LANGUAGES = [
  "Английский", "Немецкий", "Французский", "Испанский", "Итальянский", "Польский", "Китайский", "Белорусский", "Русский как иностранный",
] as const;

export const CLASS_DIRECTIONS: Record<string, readonly string[]> = {
  science: ["Физика", "Химия", "Биология", "Астрономия", "Математика", "Экология", "Опыты и эксперименты"],
  it: [
    "Нейросети и ИИ", "Вайб-кодинг", "Игры в Roblox", "Программирование в Minecraft", "Python и ИИ", "Приложения и сайты",
    "Робототехника и умные устройства", "Дроны", "Кибербезопасность", "3D и цифровой дизайн", "Scratch для начинающих",
  ],
};
export const ALL_CLASS_DIRECTIONS = Object.values(CLASS_DIRECTIONS).flat();

/** Максимум значений и длина своего варианта. */
export const CLASS_TAXONOMY_LIMIT = 12;
export const CLASS_TAXONOMY_TEXT = 60;

/** Общий возраст занятия из возрастов групп; `null`, пока ни у одной группы возраст не выбран. */
export function ageMonthsFromGroups(groups: ReadonlyArray<{ ageGroups?: string[] | null }>) {
  const picked = AGE_RANGES.filter((range) => groups.some((group) => group.ageGroups?.includes(range.id)));
  if (!picked.length) return null;
  const open = picked.some((range) => range.maxMonths === null);
  return {
    ageMinMonths: Math.min(...picked.map((range) => range.minMonths)),
    ageMaxMonths: open ? null : Math.max(...picked.map((range) => range.maxMonths as number)),
  };
}

/** «5–7 лет, 7–9 лет» для группы. */
export function ageGroupsLabel(ids: readonly string[] | null | undefined): string {
  return AGE_RANGES.filter((range) => ids?.includes(range.id)).map((range) => range.label).join(", ");
}
