/**
 * Справочники занятий: разделы, языки, направления, условия. Общие для мастера, карточки и фильтров.
 * Значение — стабильный slug; свой вариант хранится как `own:Текст` и в фильтры не попадает.
 */
export const OWN_VALUE_PREFIX = "own:";

export interface ClassChoice {
  slug: string;
  label: string;
}

/** Slug раздела совпадает с `DiscoveryClassChip.slug`, категория предложения — `class-<slug>`. */
export const CLASS_SECTIONS: readonly ClassChoice[] = [
  { slug: "sport", label: "Спорт" },
  { slug: "creativity", label: "Творчество" },
  { slug: "dance", label: "Танцы" },
  { slug: "languages", label: "Языки" },
  { slug: "science", label: "Наука" },
  { slug: "it", label: "IT" },
  { slug: "development", label: "Общее развитие" },
];

export const CLASS_LANGUAGES: readonly ClassChoice[] = [
  { slug: "english", label: "Английский" },
  { slug: "german", label: "Немецкий" },
  { slug: "french", label: "Французский" },
  { slug: "spanish", label: "Испанский" },
  { slug: "italian", label: "Итальянский" },
  { slug: "polish", label: "Польский" },
  { slug: "chinese", label: "Китайский" },
  { slug: "belarusian", label: "Белорусский" },
  { slug: "russian-foreign", label: "Русский как иностранный" },
];

const SCIENCE_DIRECTIONS: readonly ClassChoice[] = [
  { slug: "physics", label: "Физика" },
  { slug: "chemistry", label: "Химия" },
  { slug: "biology", label: "Биология" },
  { slug: "astronomy", label: "Астрономия" },
  { slug: "math", label: "Математика" },
  { slug: "ecology", label: "Экология" },
  { slug: "experiments", label: "Опыты и эксперименты" },
];

const IT_DIRECTIONS: readonly ClassChoice[] = [
  { slug: "ai", label: "Нейросети и ИИ" },
  { slug: "vibe-coding", label: "Вайб-кодинг" },
  { slug: "roblox", label: "Игры в Roblox" },
  { slug: "minecraft", label: "Программирование в Minecraft" },
  { slug: "python", label: "Python и ИИ" },
  { slug: "apps-and-sites", label: "Приложения и сайты" },
  { slug: "robotics", label: "Робототехника и умные устройства" },
  { slug: "drones", label: "Дроны" },
  { slug: "cybersecurity", label: "Кибербезопасность" },
  { slug: "design-3d", label: "3D и цифровой дизайн" },
  { slug: "scratch", label: "Scratch для начинающих" },
];

/** Направления, обязательные для раздела. У остальных разделов их не спрашиваем. */
export const CLASS_DIRECTIONS: Readonly<Record<string, readonly ClassChoice[]>> = {
  science: SCIENCE_DIRECTIONS,
  it: IT_DIRECTIONS,
};

const labels = (choices: readonly ClassChoice[]) => choices.map((choice) => choice.label);

/** Подсказки направлений педагога по разделу: в карточке педагога хранится сам текст. */
export const TEACHER_DIRECTIONS: Readonly<Record<string, readonly string[]>> = {
  sport: ["Футбол", "Плавание", "Гимнастика", "Единоборства", "Теннис", "Лёгкая атлетика", "Шахматы", "Общая физподготовка"],
  creativity: ["Рисование", "Живопись", "Лепка и керамика", "Рукоделие", "Дизайн", "Музыка", "Вокал", "Театр", "Кулинария"],
  dance: ["Классический танец", "Современный танец", "Народный танец", "Бальные танцы", "Хип-хоп", "Ритмика", "Брейк-данс"],
  languages: labels(CLASS_LANGUAGES),
  science: labels(SCIENCE_DIRECTIONS),
  it: labels(IT_DIRECTIONS),
  development: ["Раннее развитие", "Подготовка к школе", "Логика", "Речь и чтение", "Ментальная арифметика", "Эмоциональный интеллект", "Монтессори"],
};

export const CLASS_ONLINE_PLATFORMS = ["Zoom", "Google Meet", "Telegram", "Другое"] as const;

export const CLASS_PARENT_PRESENCE = ["PRESENT", "NOT_NEEDED", "OPTIONAL"] as const;
export type ClassParentPresence = (typeof CLASS_PARENT_PRESENCE)[number];
export const CLASS_PARENT_PRESENCE_LABELS: Record<ClassParentPresence, string> = {
  PRESENT: "Присутствует",
  NOT_NEEDED: "Не нужен",
  OPTIONAL: "По желанию",
};

export const CLASS_FEATURES: readonly ClassChoice[] = [
  { slug: "mini-group", label: "Мини-группа" },
  { slug: "changing-room", label: "Есть раздевалка" },
  { slug: "no-experience", label: "Можно без подготовки" },
  { slug: "waiting-area", label: "Зона ожидания" },
];

export const isOwnValue = (value: string) => value.startsWith(OWN_VALUE_PREFIX);
export const ownValue = (text: string) => `${OWN_VALUE_PREFIX}${text}`;
export const ownValueText = (value: string) => value.slice(OWN_VALUE_PREFIX.length);

const LABELS = new Map(
  [...CLASS_LANGUAGES, ...SCIENCE_DIRECTIONS, ...IT_DIRECTIONS].map((choice) => [choice.slug, choice.label]),
);

/** Подпись языка или направления; неизвестный slug не показываем. */
export function classChoiceLabel(value: string): string | null {
  if (isOwnValue(value)) return ownValueText(value).trim() || null;
  return LABELS.get(value) ?? null;
}
