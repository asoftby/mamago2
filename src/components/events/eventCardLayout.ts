/** Оболочка ширины карточки события — как в ленте «Куда» на главной. */
export const EVENT_CARD_SHELL =
  "shrink-0 snap-start w-[44vw] min-w-[160px] max-w-[230px] sm:max-w-[250px] " +
  "lg:w-[calc((100%-4.5rem)/4)] lg:max-w-none";

/** Listing grids/masonry: 2 columns on phones, 3 on tablets, 4 from 1024px (container ≤ ~1200px). */
export const EVENT_LISTING_IMAGE_SIZES =
  "(min-width: 1200px) 290px, (min-width: 1024px) 24vw, (min-width: 640px) 32vw, 50vw";

/** Mirrors EVENT_CARD_SHELL so Next/Image selects the smallest useful source candidate. */
export const EVENT_CARD_IMAGE_SIZES =
  "(min-width: 1200px) 266px, (min-width: 1024px) calc((100vw - 136px) / 4), " +
  "(min-width: 568px) 250px, 44vw";

/** One cover shape per kind everywhere: events are portrait, classes and party offers are square. */
export const EVENT_COVER_RATIO = "4/5";
export const OFFER_COVER_RATIO = "1/1";

/** Home rows: cards of one width. */
export const HOME_CARD_SHELL = "w-40 shrink-0 snap-start lg:w-52";
export const HOME_CARD_IMAGE_SIZES = "(min-width: 1024px) 208px, 160px";
