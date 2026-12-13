import { z } from "zod";
import { normalizeSlugStrict } from "@/lib/slug/publicSlug";
import { SEO_ROBOTS_INDEX_FOLLOW, SEO_ROBOTS_NOINDEX_FOLLOW } from "./robotsConstants";

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const jsonLdObject = z.record(z.string(), z.json());

export const seoEntityPatchSchema = z.strictObject({
  // Legacy editor clients can send null for an unchanged, missing slug.
  slug: z.string().trim().min(1).max(512)
    .refine((value) => Boolean(normalizeSlugStrict(value)), "Укажите корректный slug")
    .nullable().optional(),
  seoTitle: optionalText(512),
  seoDescription: optionalText(4096),
  seoH1: optionalText(512),
  seoCanonicalUrl: z.url({ protocol: /^https?$/ })
    .trim().max(2048)
    .refine((value) => {
      const url = URL.parse(value);
      return !!url && !url.username && !url.password && !url.search && !url.hash;
    }, "Укажите полный HTTP(S) URL без параметров и фрагмента")
    .nullable().optional(),
  seoOgTitle: optionalText(512),
  seoOgDescription: optionalText(4096),
  seoOgImage: optionalText(2048),
  seoRobots: z.enum([SEO_ROBOTS_INDEX_FOLLOW, SEO_ROBOTS_NOINDEX_FOLLOW])
    .nullable().optional(),
  seoJsonLdOverride: z.union([jsonLdObject, z.array(jsonLdObject)])
    .refine((value) => JSON.stringify(value).length <= 100_000, "JSON-LD слишком большой")
    .nullable().optional(),
});
