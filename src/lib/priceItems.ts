import { z } from "zod";

export const PriceItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  price: z.string(),
  unit: z.string(),
  description: z.string().optional(),
  oldPrice: z.string().optional(),
});

export type PriceItem = z.infer<typeof PriceItemSchema>;

export const PriceItemsSchema = z.array(PriceItemSchema);

export type PriceData = {
  items: PriceItem[];
  note: string;
};

const boundedPriceItems = z.array(z.object({
  id: PriceItemSchema.shape.id.max(200),
  label: PriceItemSchema.shape.label.max(500),
  price: PriceItemSchema.shape.price.max(200),
  unit: PriceItemSchema.shape.unit.max(100),
  description: z.string().max(2_000).optional(),
  oldPrice: z.string().max(200).optional(),
})).max(200);

/**
 * Strict counterpart of `parsePriceData` for untrusted writes: same two shapes,
 * bounded, and rejecting instead of silently turning a malformed list into "no prices".
 */
export const PriceDataInputSchema = z.union([
  boundedPriceItems.transform((items): PriceData => ({ items, note: "" })),
  z.object({ items: boundedPriceItems, note: z.string().max(20_000).default("") }),
]);

export function emptyPriceData(): PriceData {
  return { items: [], note: "" };
}

export function parsePriceItems(raw: unknown): PriceItem[] {
  if (!Array.isArray(raw)) return [];
  const result = PriceItemsSchema.safeParse(raw);
  return result.success ? result.data : [];
}

/** Handles both legacy array format and new `{ items, note }` object format. */
export function parsePriceData(raw: unknown): PriceData {
  if (Array.isArray(raw)) {
    return { items: parsePriceItems(raw), note: "" };
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as { items?: unknown; note?: unknown };
    return {
      items: parsePriceItems(obj.items),
      note: typeof obj.note === "string" ? obj.note : "",
    };
  }
  return emptyPriceData();
}
