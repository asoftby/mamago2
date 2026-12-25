/**
 * Which «О предложении» fields a party offer asks, by category (spec «Конструктор ДР 3.0», 9.1, 9.8).
 * One source for the wizard UI, step completion and the review checklist.
 * Hidden fields keep their saved values: they still affect selection until the business clears them.
 */
export type PartyFieldCategory =
  | "VENUE" | "ANIMATOR" | "SHOW" | "MASTER_CLASS" | "CAKE" | "FOOD" | "DECOR" | "PHOTO" | "PROGRAM" | "OTHER";

/** Goods: ordered, not held at a place for a time. */
export const PARTY_GOODS_CATEGORIES: readonly PartyFieldCategory[] = ["CAKE", "FOOD", "DECOR"];
/** Legacy categories: kept for existing offers, not offered for new ones. */
export const PARTY_LEGACY_CATEGORIES: readonly PartyFieldCategory[] = ["PROGRAM", "OTHER"];
export const PARTY_MOUNT_MAX_MINUTES = 480;

/** DEV kill switch: NEXT_PUBLIC_PARTY_CATEGORY_FIELDS=false restores the previous field set. */
export function isPartyCategoryFieldsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PARTY_CATEGORY_FIELDS !== "false";
}

export type PartyFieldRules = {
  /** «Где проходит» (for cakes and food: «Как получить заказ»). */
  askLocation: boolean;
  askDuration: boolean;
  askChildren: boolean;
  /** Decor: optional «Время на монтаж». */
  askMountMinutes: boolean;
};

const ALL: PartyFieldRules = { askLocation: true, askDuration: true, askChildren: true, askMountMinutes: false };

export function getPartyFieldRules(
  productType: string | null | undefined,
  category: string | null | undefined,
): PartyFieldRules {
  if (productType !== "PARTY_SERVICE" || !category) return ALL;
  if (!isPartyCategoryFieldsEnabled()) {
    // Previous behaviour: goods and photo hid duration/children, location always asked.
    const goodsOrPhoto = ["CAKE", "FOOD", "DECOR", "PHOTO"].includes(category);
    return {
      askLocation: true,
      askDuration: !["CAKE", "FOOD", "DECOR"].includes(category),
      askChildren: !goodsOrPhoto,
      askMountMinutes: false,
    };
  }
  return {
    // Cakes and food keep the pickup/delivery question (it drives the «С выездом» filter); decor has none.
    askLocation: category !== "DECOR",
    askDuration: !(PARTY_GOODS_CATEGORIES as readonly string[]).includes(category),
    askChildren: !["CAKE", "DECOR", "PHOTO"].includes(category),
    askMountMinutes: category === "DECOR",
  };
}

/** Categories a business may pick; a legacy one stays visible on an offer that already has it. */
export function isSelectablePartyCategory(category: string, current: string | null | undefined): boolean {
  if (!isPartyCategoryFieldsEnabled()) return true;
  return !(PARTY_LEGACY_CATEGORIES as readonly string[]).includes(category) || category === current;
}
