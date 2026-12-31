import { ArticleLinkCardBlock } from "@/components/article/blocks/ArticleLinkCardBlock";
import { ArticleLivePlaceBlock } from "@/components/article/blocks/ArticleLivePlaceBlock";
import { ArticleEventCard } from "@/components/article/blocks/ArticleEventCard";
import { CollectionOfferCard } from "@/components/article/collection/CollectionOfferCard";
import type { ArticleMvpResolvedBlock } from "@/lib/article/articleMvpRenderData";

/**
 * Одна карточка на тип — для статей, подборок и предпросмотра в редакторе.
 * Если объект не опубликован или не выбран, читатель не видит ничего.
 */
export function ArticleActivityCard({ block }: { block: Extract<ArticleMvpResolvedBlock, { type: "activityCard" }> }) {
  const card = block.card;
  if (!card) return null;
  if (card.kind === "place-live") return <ArticleLivePlaceBlock card={card} />;
  if (card.kind === "offer-embed") return <CollectionOfferCard card={card} />;
  if (card.kind !== "basic") return null;
  if (card.event) return <ArticleEventCard card={card} activityId={block.entityId} />;
  if (block.entityType !== "ROUTE" && block.entityType !== "ARTICLE") return null;
  return <ArticleLinkCardBlock type={block.entityType} id={block.entityId} categoryLabel={card.categoryLabel} title={card.title} href={card.href} image={card.imageUrl ?? undefined} />;
}
