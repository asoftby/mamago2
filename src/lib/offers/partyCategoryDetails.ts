/**
 * Category-specific details of a party service (prototype «Конструктор ДР 3.0», step «О предложении»).
 * Stored in Offer.details.categoryFields; one definition drives the wizard, server sanitising and
 * the public offer page. Values are descriptive only: they never change price or availability.
 */

export type PartyDetailValue = string | string[] | number | boolean;
export type PartyCategoryFields = Record<string, PartyDetailValue>;

type Base = { key: string; label: string; hint?: string };
export type PartyDetailField =
  | (Base & { kind: "multi"; options: readonly string[]; ownKey?: string; ownPlaceholder?: string })
  | (Base & { kind: "single"; options: readonly string[]; ownKey?: string; ownOption?: string; ownPlaceholder?: string })
  | (Base & { kind: "number"; min: number; max: number; step: number; unit: string; prefix?: string })
  | (Base & { kind: "switch"; onText: string });

export const PARTY_DETAIL_TEXT_MAX = 200;

const multi = (key: string, label: string, options: readonly string[], own?: string, hint?: string): PartyDetailField =>
  ({ kind: "multi", key, label, options, ...(own ? { ownKey: key + "Own", ownPlaceholder: own } : {}), ...(hint ? { hint } : {}) });
const single = (key: string, label: string, options: readonly string[], hint?: string): PartyDetailField =>
  ({ kind: "single", key, label, options, ...(hint ? { hint } : {}) });
const num = (key: string, label: string, min: number, max: number, step: number, unit: string, prefix?: string): PartyDetailField =>
  ({ kind: "number", key, label, min, max, step, unit, ...(prefix ? { prefix } : {}) });
const sw = (key: string, label: string, onText: string): PartyDetailField => ({ kind: "switch", key, label, onText });

const INCLUDED: Record<string, readonly string[]> = {
  VENUE: ["Аренда зала", "Мебель и посуда", "Уборка после праздника", "Музыка и колонка", "Проектор или экран", "Администратор на месте", "Декор зала", "Настольные игры", "Холодильник и чайник", "Парковка"],
  ANIMATOR: ["Работа аниматора", "Костюм героя", "Игры и конкурсы", "Музыка и колонка", "Реквизит", "Аквагрим", "Мыльные пузыри", "Диджей-сет", "Подарок имениннику", "Фотосессия с героем"],
  SHOW: ["Выступление", "Звук и свет", "Реквизит", "Интерактив с детьми", "Фото с артистами", "Костюмы", "Спецэффекты", "Монтаж и демонтаж", "Подарок имениннику", "Видеозапись номера"],
  MASTER_CLASS: ["Материалы", "Фартуки", "Работа мастера", "Готовая работа домой", "Упаковка", "Инструкция для родителей", "Чай и угощение", "Фото на память", "Подарок имениннику", "Уборка после занятия"],
  CAKE: ["Доставка", "Свечи", "Надпись на торте", "Топпер", "Коробка", "Нож и лопатка", "Подбор вкуса", "Эскиз по референсу", "Фото готового торта", "Подарочная упаковка"],
  FOOD: ["Доставка", "Посуда и приборы", "Салфетки", "Сервировка", "Напитки", "Детское меню", "Вегетарианское меню", "Без глютена", "Официант", "Уборка после"],
  DECOR: ["Воздушные шары", "Фотозона", "Гирлянда с именем", "Цифры из шаров", "Баннер", "Оформление стола", "Монтаж", "Демонтаж", "Композиция на вход", "Свет и подсветка"],
  PHOTO: ["Фотограф", "Видеограф", "Обработка фото", "Все исходники", "Фотокнига", "Печать фото", "Видеоклип", "Съёмка с дрона", "Монтаж ролика", "Срочная выдача"],
  PROGRAM: ["Ведущий", "Игровая программа", "Квест", "Торт", "Угощение", "Оформление", "Аквагрим", "Фото и видео", "Подарки гостям", "Уборка после"],
};

const TRAVEL: PartyDetailField[] = [
  single("travel", "Выезд и доставка за город", ["Только по городу", "За город с доплатой", "По запросу"]),
  num("km", "Доплата за км за городом", 0.5, 5, 0.5, "руб./км"),
];
const AWAY = ["ANIMATOR", "SHOW", "MASTER_CLASS", "DECOR", "PHOTO", "PROGRAM", "CAKE", "FOOD"];

const SPECIFIC: Record<string, (values: PartyCategoryFields) => PartyDetailField[]> = {
  VENUE: () => [
    multi("features", "Особенности зала", ["Игровой лабиринт", "Батуты", "Сцена", "Танцпол", "Отдельная чайная зона", "Комната для родителей", "Терраса или двор", "Панорамные окна", "Кондиционер", "Доступ с коляской"], "Своими словами, если чего-то нет в списке"),
    single("adults", "Взрослые гости", ["Входят во вместимость", "Не считаются", "С доплатой"]),
    multi("allow", "Можно своё", ["Аниматор", "Торт", "Еда", "Декор", "Фотограф"], undefined, "Что родитель может привезти или пригласить сам."),
    multi("deny", "Нельзя", ["Пиротехника", "Конфетти", "Открытый огонь", "Алкоголь"]),
  ],
  ANIMATOR: () => [
    multi("chars", "Персонажи и костюмы", ["Человек-паук", "Эльза", "Бэтмен", "Щенячий патруль", "Пираты", "Принцессы", "Миньоны", "Фея", "Клоун", "Супергерои"], "Например: свой персонаж или костюм"),
    single("team", "Сколько аниматоров", ["1", "2", "3 и больше"]),
    multi("need", "Что нужно от площадки", ["Свободная зона", "Розетка", "Стол", "Стулья", "Доступ к воде", "Тихое помещение", "Парковка у входа", "Место для переодевания", "Колонки на площадке", "Подъезд для транспорта"], "Например: проектор для заставки"),
  ],
  SHOW: () => [
    { kind: "single", key: "showType", label: "Вид шоу", options: ["Научное", "Мыльные пузыри", "Бумажное", "Фокусы", "Другое"], ownKey: "showTypeOwn", ownOption: "Другое", ownPlaceholder: "Например: шоу гигантских пузырей" },
    multi("need", "Требования к площадке", ["Потолок от 2,7 м", "Свободная зона", "Розетка", "Доступ к воде", "Затемнение окон", "Ровный пол", "Стол для реквизита", "Тихое помещение", "Парковка у входа", "Время на подготовку"], "Например: нужен выход на улицу"),
    multi("safe", "Ограничения", ["Только в помещении", "Можно на улице", "Нужна вода", "Нужно электричество"]),
  ],
  MASTER_CLASS: () => [
    multi("result", "Что ребёнок унесёт с собой", ["Свою поделку", "Магнит", "Слайм", "Мини-пиццу", "Раскраску", "Фартук", "Открытку", "Сертификат мастера", "Сладкий подарок", "Фото с работой"], "Например: брелок"),
    sw("mat", "Материалы входят в цену", "Да, всё привозим"),
    multi("need", "Что нужно от площадки", ["Столы на всех детей", "Раковина", "Стулья", "Розетки", "Клеёнка на столы", "Проветриваемое помещение", "Место для сушки работ", "Парковка у входа", "Свободная зона", "Доступ к воде"], "Например: удлинитель"),
  ],
  CAKE: (values) => [
    multi("sweet", "Что делаете", ["Торты", "Капкейки", "Кейк-попсы", "Сладкий стол", "Пряники", "Макаронс", "Эклеры", "Маффины", "Конфеты", "Зефир"], "Например: меренговый рулет"),
    single("cunit", "Цена указывается", ["За 1 кг", "За штуку", "За набор"], "Описание для родителя; сама цена задаётся на шаге «Услуги и цены»."),
    ...(values.cunit === "За штуку" || values.cunit === "За набор"
      ? [num("qtyMin", "Минимальный заказ", 1, 100, 1, values.cunit === "За штуку" ? "шт" : "наб."), num("qtyMax", "Максимальный заказ", 1, 500, 1, values.cunit === "За штуку" ? "шт" : "наб.")]
      : [num("weightMin", "Минимальный вес заказа", 0.5, 10, 0.5, "кг"), num("weightMax", "Максимальный вес", 1, 20, 0.5, "кг")]),
    multi("fill", "Начинки", ["Шоколадная", "Ванильная", "Ягодная", "Карамельная", "Творожная", "Фруктовая", "Йогуртовая", "Медовая", "Орехи", "Без сахара"], "Например: маракуйя и манго"),
    num("leadDays", "Заказать не позже чем за", 1, 14, 1, "дн."),
    sw("ref", "Принимаю фото-референс", "Родитель сможет приложить картинку"),
    single("deliv", "Доставка", ["Самовывоз", "Доставка в зал", "Доставка бесплатно"]),
  ],
  FOOD: () => [
    multi("menu", "Что входит в порцию на 1 ребёнка", ["Пицца", "Канапе", "Фрукты", "Мини-бургер", "Сэндвич", "Нарезка", "Овощи", "Соки и морсы", "Паста", "Запеканка"], "Например: порция картошки фри"),
    multi("allergy", "Аллергены", ["Глютен", "Орехи", "Лактоза", "Яйца", "Мёд", "Цитрусовые", "Шоколад", "Рыба", "Соя", "Без аллергенов"], "Например: клубника"),
    single("deliv", "Подача", ["Доставка", "Доставка и сервировка", "Готовим на месте"]),
  ],
  DECOR: () => [sw("ref", "Принимаю фото-референс", "Родитель сможет приложить картинку")],
  PHOTO: () => [
    num("photos", "Сколько фото отдаём", 10, 300, 10, "фото", "от"),
    num("dueDays", "Срок сдачи", 1, 30, 1, "дн."),
    single("video", "Формат видео", ["Нет", "Ролик 1–2 мин", "Рилс вертикальный"]),
  ],
  PROGRAM: () => [sw("host", "Ведущий входит в праздник", "Да")],
  OTHER: () => [],
};

/** Fields of the category, in display order. Depends on values only for CAKE (weight vs quantity). */
export function getPartyCategoryFieldDefs(category: string | null | undefined, values: PartyCategoryFields = {}): PartyDetailField[] {
  if (!category || !SPECIFIC[category]) return [];
  const included = INCLUDED[category]
    ? [multi("incc", category === "FOOD" ? "Что ещё входит в заказ" : "Что входит", INCLUDED[category])]
    : [];
  return [...included, ...SPECIFIC[category](values), ...(AWAY.includes(category) ? TRAVEL : [])];
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim().slice(0, PARTY_DETAIL_TEXT_MAX);
  return text || null;
}

/** Keeps only known keys and allowed values for the category; drops everything else. Server and client. */
export function sanitizePartyCategoryFields(category: string | null | undefined, raw: unknown): PartyCategoryFields {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const out: PartyCategoryFields = {};
  // CAKE's weight/quantity fields depend on the unit, so it is read first.
  const unit = typeof input.cunit === "string" && ["За 1 кг", "За штуку", "За набор"].includes(input.cunit) ? input.cunit : null;
  {
    for (const field of getPartyCategoryFieldDefs(category, unit ? { cunit: unit } : {})) {
      const value = input[field.key];
      if (field.kind === "multi") {
        if (Array.isArray(value)) {
          const list = [...new Set(value.filter((item): item is string => typeof item === "string" && field.options.includes(item)))];
          if (list.length) out[field.key] = list;
        }
      } else if (field.kind === "single") {
        if (typeof value === "string" && field.options.includes(value)) out[field.key] = value;
      } else if (field.kind === "number") {
        if (typeof value === "number" && Number.isFinite(value) && value >= field.min && value <= field.max) {
          out[field.key] = Math.round(value / field.step) * field.step;
        }
      } else if (typeof value === "boolean") {
        out[field.key] = value;
      }
      const ownKey = "ownKey" in field ? field.ownKey : undefined;
      if (ownKey) {
        const ownAllowed = field.kind !== "single" || !field.ownOption || out[field.key] === field.ownOption;
        const own = ownAllowed ? cleanText(input[ownKey]) : null;
        if (own) out[ownKey] = own;
      }
    }
  }
  return out;
}

const fmtNumber = (value: number) => String(value).replace(".", ",");

/** Label and text of each filled field, for the public offer page. */
export function formatPartyCategoryFields(category: string | null | undefined, raw: unknown): { label: string; value: string }[] {
  const values = sanitizePartyCategoryFields(category, raw);
  const rows: { label: string; value: string }[] = [];
  for (const field of getPartyCategoryFieldDefs(category, values)) {
    const value = values[field.key];
    const own = "ownKey" in field && field.ownKey ? values[field.ownKey] : undefined;
    let text: string | null = null;
    if (field.kind === "multi") {
      const list = [...(Array.isArray(value) ? value : []), ...(typeof own === "string" ? [own] : [])];
      text = list.length ? list.join(", ") : null;
    } else if (field.kind === "single") {
      text = typeof value === "string" ? (field.ownOption === value && typeof own === "string" ? own : value) : null;
    } else if (field.kind === "number") {
      text = typeof value === "number" ? [field.prefix, fmtNumber(value), field.unit].filter(Boolean).join(" ") : null;
    } else if (typeof value === "boolean") {
      text = value ? "Да" : "Нет";
    }
    if (text) rows.push({ label: field.label, value: text });
  }
  return rows;
}
