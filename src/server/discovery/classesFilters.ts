import type { ActivityFormat } from "@prisma/client";
import { CLASS_DIRECTIONS, CLASS_LANGUAGES } from "@/lib/offers/classCatalog";

/** Признаки занятия для фильтров каталога; лежат в общем кеше кандидатов. */
export type FilterableClass = {
  classFormat: ActivityFormat | null;
  classLanguages: string[];
  classDirections: string[];
};

export type ClassesFilters = { format: ActivityFormat | null; language: string | null; direction: string | null };
export const NO_CLASSES_FILTERS: ClassesFilters = { format: null, language: null, direction: null };

export type ClassesFacets = { formats: Array<"OFFLINE" | "ONLINE">; languages: string[]; directions: string[] };

/** Старые занятия без формата проходят на месте: без места их нельзя было опубликовать. */
const formatOf = (offer: FilterableClass): ActivityFormat => offer.classFormat ?? "OFFLINE";
const hasFormat = (offer: FilterableClass, format: ActivityFormat) =>
  format === "HYBRID" ? formatOf(offer) === "HYBRID" : formatOf(offer) === format || formatOf(offer) === "HYBRID";

export function filterClasses<T extends FilterableClass>(offers: readonly T[], filters: ClassesFilters): T[] {
  return offers.filter((offer) =>
    (!filters.format || hasFormat(offer, filters.format)) &&
    (!filters.language || offer.classLanguages.includes(filters.language)) &&
    (!filters.direction || offer.classDirections.includes(filters.direction)));
}

/** Только варианты, по которым в разделе есть занятия: пустой фильтр не предлагаем. */
export function classesFacets(offers: readonly FilterableClass[], section: string | null): ClassesFacets {
  const used = (choices: readonly { slug: string }[], key: "classLanguages" | "classDirections") =>
    choices.map((choice) => choice.slug).filter((slug) => offers.some((offer) => offer[key].includes(slug)));
  const formats = (["OFFLINE", "ONLINE"] as const).filter((format) => offers.some((offer) => hasFormat(offer, format)));
  return {
    formats: formats.length > 1 ? [...formats] : [],
    languages: section === "languages" ? used(CLASS_LANGUAGES, "classLanguages") : [],
    directions: section ? used(CLASS_DIRECTIONS[section] ?? [], "classDirections") : [],
  };
}

/** `?format=` общий для каталогов, `?lang=` и `?dir=` есть только у занятий. */
export function parseClassesFilters(params: Pick<URLSearchParams, "get">, format: ActivityFormat | null): ClassesFilters {
  const known = (value: string | null, choices: readonly { slug: string }[]) =>
    value && choices.some((choice) => choice.slug === value) ? value : null;
  return {
    format,
    language: known(params.get("lang"), CLASS_LANGUAGES),
    direction: known(params.get("dir"), Object.values(CLASS_DIRECTIONS).flat()),
  };
}
