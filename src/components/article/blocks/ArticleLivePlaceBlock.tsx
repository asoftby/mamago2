import Link from "next/link";
import { PublicCatalogCardCategory, PublicCatalogCardCover, PublicCatalogCardDetails } from "@/components/catalog/PublicCatalogCardCore";
import { formatSharedPrice } from "@/domain/pricing/structuredPrice";
import { PlaceSaveHeart } from "@/features/save/PlaceSaveHeart";
import { formatVenueAddressForPublicDisplay } from "@/lib/event/formatVenueAddressForDisplay";
import type { ResolvedArticlePlaceCard } from "@/lib/place/articlePlaceLiveData";
import { ARTICLE_CARD_IMAGE_SIZES, ArticleCardSlot } from "./ArticleCardSlot";
import { ArticlePlaceOffers } from "./ArticlePlaceOffers";

/** Место в публикации — та же карточка, что у событий на главной; ниже его предложения. */
export function ArticleLivePlaceBlock({ card: { place, sections } }: { card: ResolvedArticlePlaceCard }) {
  const embed = place.embedCard;
  const title = embed?.title ?? place.title;
  const href = embed?.href ?? place.href;
  const image = sections.image ? embed?.coverImageUrl ?? place.imageUrl : null;
  const category = embed?.categoryLabel || "Место";
  const address = !sections.address ? null
    : embed?.metroName ? `м. ${embed.metroName}`
    : formatVenueAddressForPublicDisplay(embed?.address ?? place.address) || null;

  return (
    <>
      <ArticleCardSlot>
        <Link href={href} className="group block !text-[#141210]">
          <PublicCatalogCardCover imageUrl={image} title={title} imageSizes={ARTICLE_CARD_IMAGE_SIZES}
            placeholder={<PublicCatalogCardCategory label={category} placeholder />} />
          <PublicCatalogCardDetails title={title} label={address}
            priceLabel={sections.price ? formatSharedPrice(place.price) : null}
            category={<PublicCatalogCardCategory label={category} />} />
        </Link>
        <PlaceSaveHeart
          placeId={embed?.placeId ?? place.id}
          placeSlug={embed?.slug ?? place.id}
          placeTitle={title}
          coverImageUrl={image}
          source="article-place-embed"
          className="absolute right-3 top-3 h-11 w-11 !border-0 bg-[rgba(250,247,241,0.82)] shadow-[0_1px_4px_rgba(20,18,16,0.10)] backdrop-blur-[6px] sm:h-8 sm:w-8"
          iconClassName="h-5 w-5 sm:h-4 sm:w-4"
        />
      </ArticleCardSlot>
      {embed ? <ArticlePlaceOffers tabs={embed.tabs} /> : null}
    </>
  );
}
