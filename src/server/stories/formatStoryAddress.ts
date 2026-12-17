import { formatSearchAddress } from "@/lib/search/compactSearchPresentation";

export function formatStoryAddress(line: string | null, city: string | null): string | undefined {
  const cleaned = line?.replace(/(область)\s+\d{6}(?=,|$)/gi, "$1")
    .replace(/(?:,\s*|^)\d{6}(?=,|$)/g, "");
  const address = formatSearchAddress(cleaned, city);
  return address?.split(", ").map((part) => {
    const compact = part.replace(/^(г\.|ул\.)\s+/i, "$1");
    if (!/^(?:ул\.|улица\s|проспект\s|пр-т\s|пр\.|пер\.|переулок\s|бульвар\s)/i.test(compact)) {
      return compact;
    }
    return compact.replace(/(\S)\s+(\d+[а-яёa-z]?(?:[/-]\d+[а-яёa-z]?)?)$/i, "$1, $2");
  }).join(", ") || undefined;
}
