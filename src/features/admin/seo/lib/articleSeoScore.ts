import { stripHtml } from "@/lib/publications/breakingNewsSeo";

/** Наш чек-лист SEO статьи: сумма баллов ровно 100. Это не оценка Google. */
export type ArticleSeoInput = {
  title: string;
  description: string;
  hasCover: boolean;
  coverCaption: string;
  hasCategory: boolean;
  tagCount: number;
  slug: string;
  blocks: ReadonlyArray<{ type: string; text?: unknown }>;
};

export type ArticleSeoCheck = { id: string; label: string; hint: string; points: number; passed: boolean };

const MIN_TEXT_LENGTH = 1500;
const TEXT_BLOCKS = new Set(["intro", "text", "quote", "callout", "heading"]);

export function scoreArticleSeo(input: ArticleSeoInput): { score: number; checks: ArticleSeoCheck[] } {
  const blockText = (block: { text?: unknown }) => (typeof block.text === "string" ? block.text : "");
  const textLength = input.blocks
    .filter((block) => TEXT_BLOCKS.has(block.type))
    .reduce((sum, block) => sum + stripHtml(blockText(block)).trim().length, 0);
  const titleLength = input.title.trim().length;
  const descriptionLength = input.description.trim().length;
  const hasInternalLink = input.blocks.some(
    (block) => block.type === "activityCard" || /href="(\/(?!\/)|https?:\/\/(www\.)?mamago\.by)/i.test(blockText(block)),
  );

  const check = (id: string, points: number, passed: boolean, label: string, hint: string): ArticleSeoCheck => ({
    id, points, passed, label, hint,
  });
  const checks = [
    check("title", 15, titleLength >= 40 && titleLength <= 60, "Заголовок 40–60 знаков", `Сейчас ${titleLength}.`),
    check("description", 15, descriptionLength >= 120 && descriptionLength <= 160, "Описание 120–160 знаков", `Сейчас ${descriptionLength}.`),
    check("text", 15, textLength >= MIN_TEXT_LENGTH, `Текст от ${MIN_TEXT_LENGTH} знаков`, `Сейчас ${textLength}.`),
    check("cover", 10, input.hasCover, "Обложка", "Загрузите обложку."),
    check("intro", 10, input.blocks.some((b) => b.type === "intro" && stripHtml(blockText(b)).trim().length > 0), "Вступление", "Заполните блок «Вступление»."),
    check("headings", 10, input.blocks.filter((b) => b.type === "heading" && blockText(b).trim()).length >= 2, "Минимум два подзаголовка", "Разделите текст блоками «Заголовок»."),
    check("caption", 5, input.coverCaption.trim().length > 0, "Подпись к обложке", "Опишите, что на фото."),
    check("links", 5, hasInternalLink, "Ссылка внутри mamaGo", "Добавьте карточку или ссылку на другой материал."),
    check("category", 5, input.hasCategory, "Основная категория", "Выберите категорию."),
    check("tags", 5, input.tagCount > 0, "Теги", "Добавьте хотя бы один тег."),
    check("slug", 5, /^[a-z0-9-]{1,60}$/.test(input.slug.trim()), "Короткий адрес латиницей", "До 60 знаков: a–z, цифры, дефис."),
  ];

  return { score: checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0), checks };
}
