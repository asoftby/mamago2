/** A ticket URL is an external navigation target, never a fetch target. */
export const SESSION_TICKET_URL_MAX_LENGTH = 4096;

export function normalizeSessionTicketUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  if (!raw || raw.length > SESSION_TICKET_URL_MAX_LENGTH ||
    !/^https?:\/\//i.test(raw) || /[\s\\]/u.test(raw) ||
    [...raw].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return undefined;
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return undefined;
    // Keep signed/partner URLs byte-for-byte, apart from outer whitespace.
    return raw;
  } catch {
    return undefined;
  }
}

/** Missing legacy field is not an instruction to erase existing DB metadata. */
export function explicitSessionTicketUrl(value: unknown): string | null | undefined {
  if (value === null || (typeof value === "string" && !value.trim())) return null;
  // A transient invalid draft is not an explicit clear. Submit validates
  // separately; public navigation only uses validated URLs.
  return normalizeSessionTicketUrl(value);
}

export type SessionTicketOverride = { date: string; buyUrl: string | null };
