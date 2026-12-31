import { extractPlainTextFromHtml } from "@/lib/richtext/utils";
import type { ArticleContentPayload } from "@/lib/publications/articleMvp";

export const ARTICLE_SEASON_KIND_LABELS = {
  EVERGREEN: "Постоянный материал",
  SEASONAL: "Сезонный материал",
  ONE_OFF: "Разовый материал с датой",
} as const;
export type ArticleSeasonKind = keyof typeof ARTICLE_SEASON_KIND_LABELS;

export type ArticleSeasonSuggestion = {
  kind: ArticleSeasonKind;
  /** Set only when the article is seasonal and the occasion exists in the calendar. */
  occasionId: string | null;
  confidence: number;
  reason: string;
};

/** Text blocks only: ids, media and contacts of linked cards are never sent to the model. */
export function articlePlainText(content: ArticleContentPayload): string {
  return content.blocks
    .flatMap((block) => ("text" in block && typeof block.text === "string" ? [extractPlainTextFromHtml(block.text)] : []))
    .filter(Boolean)
    .join("\n");
}
