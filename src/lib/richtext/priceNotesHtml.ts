/**
 * Единое поле «Подробнее о стоимости» события (Notes-style редактор).
 *
 * Одно HTML-поле (scheduleJson.priceDetails) заменяет пару
 * «Детали стоимости» (HTML) + «Детализация цен» (priceItems { items, note }).
 * Модуль без React/CSS: используется API-роутами (санитайзинг при сохранении),
 * серверной сборкой страницы события и мапперами визарда.
 *
 * Автор выбирает только структуру (заголовок, жирный, список, ссылка, таблица,
 * мелкий текст, блок «Информация»); внешний вид задаёт сайт. Поэтому allowlist
 * не пропускает style, цвета, шрифты и любые классы, кроме двух наших.
 */

import sanitizeHtml from "sanitize-html";
import { parsePriceData, type PriceData } from "@/lib/priceItems";
import { isRichTextMeaningful } from "@/lib/richtext/utils";

/** Абзац-сноска: серый мелкий текст (пометки со звёздочкой, условия). */
export const PRICE_NOTES_FINE_PRINT_CLASS = "mg-fine-print";
/** Блок «Информация»: лёгкий фон и иконка ⓘ. */
export const PRICE_NOTES_INFO_CLASS = "mg-info-block";

const ALLOWED_TAGS = [
  "p", "br", "div", "h3",
  "strong", "b", "em", "i", "u",
  "ul", "ol", "li",
  "a",
  "table", "thead", "tbody", "tr", "th", "td",
];

const BASE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "target", "rel"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan"],
    p: ["class"],
    div: ["class"],
  },
  allowedClasses: {
    p: [PRICE_NOTES_FINE_PRINT_CLASS],
    div: [PRICE_NOTES_INFO_CLASS],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nonTextTags: ["script", "style", "textarea", "option", "template", "noscript"],
  parser: { decodeEntities: true },
  transformTags: {
    // Чужие заголовки (вставка из Word/сайтов) сводим к одному уровню.
    h1: "h3",
    h2: "h3",
    h4: "h3",
    h5: "h3",
    h6: "h3",
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target?.toLowerCase() === "_blank"
        ? { ...attribs, rel: "noopener noreferrer" }
        : attribs,
    }),
  },
};

/** Санитайзинг HTML поля стоимости. SSR-safe, одинаков на сервере и клиенте. */
export function sanitizePriceNotesHtml(
  html: string | null | undefined,
  textFilter?: (text: string, tagName: string) => string,
  options?: { dropEmptyRows?: boolean },
): string {
  if (!html) return "";
  const prepared = /<[a-z][\s\S]*>/i.test(html.trim())
    ? html
    : `<p>${escapeHtml(html).replace(/\n/g, "<br>")}</p>`;
  let clean = sanitizeHtml(prepared, { ...BASE_OPTIONS, textFilter }).replace(/<br \/>/g, "<br>");
  if (options?.dropEmptyRows) {
    // Пустые строки таблицы, оставленные в редакторе, посетителю не показываем.
    clean = clean
      .replace(/<tr>(?:<t[dh](?: [^>]*)?>(?:<p>(?:<br>)?<\/p>|\s)*<\/t[dh]>)+<\/tr>/g, "")
      .replace(/<table><tbody><\/tbody><\/table>/g, "");
  }
  return clean;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Старая разметка заметки PriceListEditor: **жирный** и *курсив*. */
function legacyInlineToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
}

function legacyNoteToHtml(note: string): string {
  const out: string[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length === 0) return;
    out.push(`<ul>${bullets.map((item) => `<li><p>${legacyInlineToHtml(item)}</p></li>`).join("")}</ul>`);
    bullets = [];
  };
  for (const raw of note.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ")) {
      bullets.push(line.slice(2).trim());
      continue;
    }
    flush();
    if (line) out.push(`<p class="${PRICE_NOTES_FINE_PRINT_CLASS}">${legacyInlineToHtml(line)}</p>`);
  }
  flush();
  return out.join("");
}

function legacyPriceCell(price: string, unit: string): string {
  const raw = price.trim();
  const amount = raw.replace(/\uE901|\bBYN\b|\bBr\b|руб\.?|р\./gi, "").trim();
  const value = /^\d[\d\s\u00A0.,]*$/.test(amount) ? `${amount} BYN` : raw;
  const tail = unit.trim();
  return escapeHtml(tail ? `${value} ${tail}` : value);
}

/**
 * Старые строки «Детализации цен» → таблица в 2 колонки + сноски.
 * Описание позиции уходит мелким текстом под название, как на макете.
 */
export function legacyPriceDataToHtml(data: PriceData): string {
  const parts: string[] = [];
  const rows = data.items
    .filter((item) => item.label.trim() || item.price.trim())
    .map((item) => {
      const description = item.description?.trim()
        ? `<p class="${PRICE_NOTES_FINE_PRINT_CLASS}">${escapeHtml(item.description.trim())}</p>`
        : "";
      return `<tr><td><p>${escapeHtml(item.label.trim())}</p>${description}</td><td><p>${legacyPriceCell(item.price, item.unit)}</p></td></tr>`;
    });
  if (rows.length > 0) parts.push(`<table><tbody>${rows.join("")}</tbody></table>`);
  if (data.note.trim()) parts.push(legacyNoteToHtml(data.note));
  return parts.join("");
}

export function hasLegacyPriceData(raw: unknown): boolean {
  const data = parsePriceData(raw);
  return data.items.length > 0 || data.note.trim().length > 0;
}

/**
 * Совместимость без миграции БД: HTML поля + старые priceItems → один HTML.
 * Порядок как на старой странице: сначала текст, затем строки цен и заметка.
 */
export function mergeLegacyPriceNotesHtml(
  detailsHtml: string | null | undefined,
  rawPriceItems: unknown,
): string {
  const details = detailsHtml && isRichTextMeaningful(detailsHtml) ? detailsHtml.trim() : "";
  const legacy = legacyPriceDataToHtml(parsePriceData(rawPriceItems));
  return `${details}${legacy}`;
}

/** Минимальная числовая цена из старых строк (для автозаполнения «Цена от»). */
export function minLegacyPrice(rawPriceItems: unknown): number | null {
  const values = parsePriceData(rawPriceItems).items
    .map((item) => Number(item.price.replace(/\s| /g, "").replace(",", ".")))
    .filter((value) => Number.isFinite(value) && value > 0);
  return values.length > 0 ? Math.min(...values) : null;
}

/**
 * Санитайзинг scheduleJson.priceDetails во входящем payload формы события.
 * Возвращает тот же объект, если поля нет.
 */
export function sanitizeScheduleJsonPriceDetails<T extends Record<string, unknown>>(scheduleJson: T): T {
  if (typeof scheduleJson.priceDetails !== "string") return scheduleJson;
  const clean = sanitizePriceNotesHtml(scheduleJson.priceDetails);
  return { ...scheduleJson, priceDetails: isRichTextMeaningful(clean) ? clean : "" };
}

// ─── Публичный рендер ────────────────────────────────────────────────────────

/** SVG символа BYN (тот же path, что в BelarusianRubleIcon), размер «sm». */
const BYN_ICON_HTML =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 945 1170" role="img" aria-label="бел. руб." ' +
  'style="display:inline-block;width:0.56em;height:0.72em;vertical-align:middle;transform:translateY(-0.03em)" fill="currentColor">' +
  '<path fill-rule="evenodd" clip-rule="evenodd" d="M945 826Q941 973 837 1070Q733 1167 578 1170H295H166V890H0V760H166V0H816V130H295V482H578Q733 486 837 583Q941 680 945 826ZM295 759H592V891H295V1041H579Q680 1039 748 977Q815 917 818 826Q815 734 747.5 673Q680 612 579 610H437H295Z"/></svg>';

const LEGACY_GLYPH_RE = //g;
const AMOUNT_CURRENCY_RE = /(\d)(?:\s|&nbsp;| )*(?:BYN|Br|руб\.?|р\.)(?![\p{L}\d])/gu;
const STANDALONE_BYN_RE = /\bBYN\b/g;

/** Только текстовые узлы (вызывается из textFilter после экранирования). */
export function priceNotesCurrencyTextFilter(escapedText: string): string {
  return escapedText
    .replace(LEGACY_GLYPH_RE, BYN_ICON_HTML)
    .replace(AMOUNT_CURRENCY_RE, `$1&nbsp;${BYN_ICON_HTML}`)
    .replace(STANDALONE_BYN_RE, BYN_ICON_HTML);
}

/**
 * HTML блока «Сколько это стоит» для страницы события: поле + старые priceItems,
 * санитайзинг, валюта → символ BYN. Пустая строка, если показывать нечего.
 */
export function buildPublicPriceNotesHtml(
  detailsHtml: string | null | undefined,
  rawPriceItems: unknown,
): string {
  const merged = mergeLegacyPriceNotesHtml(detailsHtml, rawPriceItems);
  if (!merged) return "";
  const clean = sanitizePriceNotesHtml(merged, (text) => priceNotesCurrencyTextFilter(text), {
    dropEmptyRows: true,
  });
  return isRichTextMeaningful(clean) ? clean : "";
}

/**
 * Начальное значение редактора: поле + старые priceItems, санитайзинг и
 * нормализация валюты в токен BYN только в текстовых узлах (не трогает теги,
 * в отличие от normalizeRichTextCurrency, который превращает `<br>` в `<BYN>`).
 */
export function priceNotesHtmlForEditor(
  detailsHtml: string | null | undefined,
  rawPriceItems: unknown,
): string {
  const merged = mergeLegacyPriceNotesHtml(detailsHtml, rawPriceItems);
  if (!merged) return "";
  const clean = sanitizePriceNotesHtml(merged, (text) =>
    text.replace(LEGACY_GLYPH_RE, "BYN").replace(AMOUNT_CURRENCY_RE, "$1 BYN"),
  );
  return isRichTextMeaningful(clean) ? clean : "";
}

/**
 * Атомарность переноса на сервере (PATCH события). Автосохранение формы
 * отправляет только изменённые части: если автор не трогал стоимость,
 * scheduleJson (с уже перенесённым HTML) может не прийти, а пустой priceItems
 * придёт. Тогда старые строки переносим в priceDetails здесь же, в той же
 * записи, чтобы очистка priceItems никогда не теряла данные.
 */
export function foldLegacyPriceItemsOnClear(input: {
  scheduleJsonProvided: boolean;
  incomingPriceItems: unknown;
  existingPriceItems: unknown;
  nextScheduleJson: Record<string, unknown>;
}): Record<string, unknown> {
  const clearsLegacy =
    input.incomingPriceItems !== undefined &&
    !hasLegacyPriceData(input.incomingPriceItems) &&
    hasLegacyPriceData(input.existingPriceItems);
  if (!clearsLegacy || input.scheduleJsonProvided) return input.nextScheduleJson;
  const current =
    typeof input.nextScheduleJson.priceDetails === "string" ? input.nextScheduleJson.priceDetails : "";
  const merged = sanitizePriceNotesHtml(mergeLegacyPriceNotesHtml(current, input.existingPriceItems));
  return { ...input.nextScheduleJson, priceDetails: merged };
}
