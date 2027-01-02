import type { ArticleBlockMvp } from "@/lib/publications/articleMvp";
import { normalizeInstagramUsername } from "@/lib/instagram/extractUsername";
import { normalizePhoneToE164 } from "@/lib/phone/e164";

/**
 * О ком статья: карточки каталога, блоки контактов, телефоны, ссылки и названия в кавычках.
 * Только разбор текста, без базы: совпадения с каталогом и клиентами ищет сервер.
 */
export type MentionOrigin = "CARD" | "EVENT" | "OFFER" | "CONTACTS" | "TEXT" | "MANUAL";
export const MENTION_ORIGIN_LABELS: Record<MentionOrigin, string> = {
  CARD: "Карточка места в статье", EVENT: "Карточка события в статье", OFFER: "Карточка предложения в статье",
  CONTACTS: "Блок контактов в статье", TEXT: "Упоминание в тексте", MANUAL: "Добавлено вручную",
};

export type FoundMention = {
  origin: MentionOrigin;
  name: string;
  entity: { type: "PLACE" | "EVENT" | "OFFER"; id: string } | null;
  phones: string[];
  email: string | null;
  websites: string[];
  handles: string[];
};

const PHONE = /(?<![\d+])(?:\+?375|8)[\s\-–()]*0?\d{2,4}(?:[\s\-–()]*\d){5,7}(?!\d)/g;
/** Своё, соцсети, карты и энциклопедии: ссылка на них не говорит, о ком статья. */
const COMMON_HOSTS = /(^|\.)(mamago\.by|mamago\.local|facebook\.com|instagram\.com|fb\.com|vk\.com|ok\.ru|youtube\.com|youtu\.be|tiktok\.com|t\.me|telegram\.me|viber\.com|whatsapp\.com|wa\.me|twitter\.com|x\.com|threads\.(net|com)|google\.[a-z.]+|goo\.gl|yandex\.[a-z.]+|2gis\.[a-z.]+|wikipedia\.org|pinterest\.com)$/i;
const QUOTED = /[«“„"]([^«»“”„"]{2,80})[»”“"]/g;

export function instagramAccount(url: string): string | null {
  const account = /(^|\/\/|\.)instagram\.com\//i.test(url) ? normalizeInstagramUsername(url) : null;
  return account ? `@${account.toLowerCase()}` : null;
}

export function websiteHost(url: string): string | null {
  try {
    const { protocol, hostname } = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const host = hostname.toLowerCase().replace(/^www\./, "");
    return /^https?:$/.test(protocol) && host.includes(".") && !COMMON_HOSTS.test(host) ? host : null;
  } catch {
    return null;
  }
}

const unique = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))];
const phonesIn = (text: string) => unique((text.match(PHONE) ?? []).map((phone) => normalizePhoneToE164(phone)));
const quotedIn = (text: string) => [...text.matchAll(QUOTED)].map((match) => match[1]!.trim()).filter((name) => /[a-zа-яё]/i.test(name));
export const mentionName = (name: string) => name.toLowerCase().replace(/ё/g, "е").replace(/[«»“”„"']/g, "").replace(/\s+/g, " ").trim();

type Line = { heading: boolean; text: string; links: string[] };
const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', laquo: "«", raquo: "»", ndash: "–", mdash: "—" };

function toLines(html: string): Line[] {
  return html
    .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>/gi, "\u0002$1\u0003")
    .replace(/<h[1-6]\b[^>]*>/gi, "\n\u0001")
    .replace(/<(?:br|\/p|\/li|\/h[1-6]|\/div|\/tr|\/blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d{1,6})|([a-z]+));/gi, (all, code: string | undefined, name: string | undefined) =>
      code ? String.fromCodePoint(Math.min(Number(code), 0x10ffff)) : ENTITIES[name!.toLowerCase()] ?? all)
    .split("\n")
    .map((raw) => ({
      heading: raw.includes("\u0001"),
      links: [...raw.matchAll(/\u0002([^\u0003]*)\u0003/g)].map((match) => match[1]!),
      text: raw.replace(/\u0002[^\u0003]*\u0003/g, "").replace(/\u0001/g, "").replace(/\s+/g, " ").trim(),
    }))
    .filter((line) => line.text || line.links.length);
}

const isText = (block: ArticleBlockMvp): block is Extract<ArticleBlockMvp, { type: "intro" | "text" | "callout" | "quote" | "heading" }> =>
  ["intro", "text", "callout", "quote", "heading"].includes(block.type);

/** Названия в кавычках: сервер проверит, нет ли в каталоге места с точно таким же названием. */
export function quotedNames(blocks: ArticleBlockMvp[]): string[] {
  const names = new Map<string, string>();
  for (const block of blocks) {
    if (!isText(block)) continue;
    for (const line of toLines(block.text)) for (const name of quotedIn(line.text)) names.set(mentionName(name), name);
  }
  return [...names.values()].slice(0, 200);
}

export function findMentions(blocks: ArticleBlockMvp[]): FoundMention[] {
  const found: FoundMention[] = [];
  let heading = "";
  let current = "";
  let open: FoundMention | null = null;
  const startSection = (title: string) => {
    heading = (quotedIn(title)[0] ?? title.replace(/^\s*\d+[.)]\s*/, "")).slice(0, 200);
    current = "";
    open = null;
  };

  for (const block of blocks) {
    if (block.type === "activityCard") {
      if (block.entityId.trim() && (block.entityType === "PLACE" || block.entityType === "EVENT" || block.entityType === "OFFER")) {
        found.push({
          origin: block.entityType === "PLACE" ? "CARD" : block.entityType, name: "",
          entity: { type: block.entityType, id: block.entityId.trim() }, phones: [], email: null, websites: [], handles: [],
        });
      }
      continue;
    }
    if (block.type === "contacts" || block.type === "info") {
      const { subject, data } = block;
      const socials = data.socials.map((social) => social.url);
      const entity = subject?.catalogEntityId && (subject.catalogEntityType === "PLACE" || subject.catalogEntityType === "EVENT" || subject.catalogEntityType === "OFFER")
        ? { type: subject.catalogEntityType, id: subject.catalogEntityId } : null;
      const mention: FoundMention = {
        origin: entity?.type === "PLACE" ? "CARD" : "CONTACTS", name: (subject?.title.trim() || current || heading).slice(0, 200), entity,
        phones: unique(data.phones.map((phone) => normalizePhoneToE164(phone.value))), email: data.email?.trim().toLowerCase() || null,
        websites: unique([data.website ?? null].map((url) => (url && websiteHost(url) ? url : null))),
        handles: unique(socials.map(instagramAccount)),
      };
      if (entity || mention.phones.length || mention.email || mention.websites.length || mention.handles.length) found.push(mention);
      continue;
    }
    if (!isText(block)) continue;
    if (block.type === "heading") {
      startSection(toLines(block.text).map((line) => line.text).join(" "));
      continue;
    }
    for (const line of toLines(block.text)) {
      if (line.heading) {
        startSection(line.text);
        continue;
      }
      const quoted = quotedIn(line.text);
      const phones = unique([...phonesIn(line.text), ...line.links.filter((link) => /^tel:/i.test(link)).map((link) => normalizePhoneToE164(link.slice(4)))]);
      const handles = unique(line.links.map(instagramAccount));
      const name = quoted[0] ?? (current || heading);
      // A link to a site is often only a source: it counts next to a name or another contact.
      const websites = phones.length || handles.length || quoted.length || current
        ? line.links.filter((link) => /^https?:/i.test(link) && websiteHost(link)) : [];
      if (phones.length || handles.length || websites.length) {
        if (open && (!name || mentionName(open.name) === mentionName(name))) {
          open.phones = unique([...open.phones, ...phones]);
          open.handles = unique([...open.handles, ...handles]);
          open.websites = unique([...open.websites, ...websites]);
        } else {
          open = { origin: "TEXT", name: name.slice(0, 200), entity: null, phones, email: null, websites, handles };
          found.push(open);
        }
      }
      if (quoted.length) current = quoted.at(-1)!.slice(0, 200);
    }
  }
  return found;
}
