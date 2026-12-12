import { stripHtml, truncateSeoText } from "../publications/breakingNewsSeo";

const META_DESCRIPTION_LIMIT = 160;

/**
 * Snippet for an article without its own SEO description: excerpt, subtitle,
 * then the first paragraph. Migrated route articles often have neither of the first two.
 */
export function articleMetaDescription(article: {
  excerpt: string | null;
  subtitle: string | null;
  blocks: ReadonlyArray<{ type: string; text?: unknown }>;
}): string | undefined {
  const own = article.excerpt?.trim() || article.subtitle?.trim();
  if (own) return own;
  for (const block of article.blocks) {
    if ((block.type !== "intro" && block.type !== "text") || typeof block.text !== "string") continue;
    const text = stripHtml(block.text);
    if (text) return truncateSeoText(text, META_DESCRIPTION_LIMIT);
  }
  return undefined;
}
