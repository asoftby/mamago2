import { normalizeEventTitle, normalizeTitle, tokenJaccard } from "@/server/modules/import/utils/string-normalize";

export function similarEventTitle(a: string, b: string): number {
  const x = normalizeEventTitle(a).replace(/ё/g, "е");
  const y = normalizeEventTitle(b).replace(/ё/g, "е");
  return x.length >= 3 && y.length >= 3 ? tokenJaccard(x, y) : 0;
}

export type DuplicateEventIdentity = {
  title: string;
  organizerId: string | null;
  locationKey: string | null;
  categoryId: string | null;
  starts: Date[];
};

export function exactDuplicateOccurrence(a: DuplicateEventIdentity, b: DuplicateEventIdentity): boolean {
  // Do not infer identity from missing place, mismatched organizer/category or title alone.
  if (!a.locationKey || a.locationKey !== b.locationKey ||
      a.organizerId !== b.organizerId || a.categoryId !== b.categoryId ||
      normalizeTitle(a.title).replace(/ё/g, "е") !== normalizeTitle(b.title).replace(/ё/g, "е")) return false;
  const starts = new Set(a.starts.map(d => d.getTime()));
  return b.starts.some(d => starts.has(d.getTime()));
}
