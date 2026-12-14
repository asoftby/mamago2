import Link from "next/link";
import Image from "next/image";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";
import type { CityBlogCategory } from "@/server/article/cityBlogCategories";
import { JOURNAL_CHIP, JOURNAL_CHIP_THUMB } from "@/components/journal/journalCategoryChipStyles";

/** Use one small cached variant for both the mosaic and individual chips.
 * Keep external URLs on the existing direct-loading path. */
function JournalChipThumbnail({ src }: { src: string }) {
  return <Image src={src} width={36} height={36}
    unoptimized={!(src.startsWith("/") && canOptimizeWithNextImage(src))}
    loading="lazy" alt="" className="size-full object-cover" />;
}

/** Home-only presentation of the same live categories and pill styling as BlogPersistentNav. */
export function HomeJournalCategoryChips({ citySlug, categories }: {
  citySlug: string;
  categories: CityBlogCategory[];
}) {
  const covers = categories.map(category => category.thumbnailUrl).filter((url): url is string => Boolean(url)).slice(0, 4);
  // Phone: 24px header→chips (18 + pt-1.5) and 24px chips→first row text (pb-2 + row py-4).
  return (
    <nav aria-label="Категории журнала" className="no-scrollbar mb-0 flex w-full gap-2 overflow-x-auto overflow-y-hidden pb-2 pt-1.5 whitespace-nowrap [scrollbar-width:none] sm:mb-[23px] sm:pb-[9px] sm:pt-1">
      <Link href={`/${citySlug}/blog`} className={`${JOURNAL_CHIP} border-primary bg-primary text-primary-foreground`}>
        <span className={`${JOURNAL_CHIP_THUMB} grid grid-cols-2 grid-rows-2 gap-px bg-background`} aria-hidden>
          {covers.length ? Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="min-h-0 min-w-0 overflow-hidden">
              <JournalChipThumbnail src={covers[i % covers.length]} />
            </span>
          )) : <span className="col-span-2 row-span-2 flex items-center justify-center bg-primary-foreground/20">М</span>}
        </span>
        Все
      </Link>
      {categories.map(category => (
        <Link key={category.id} href={`/${citySlug}/blog/category/${category.slug}`}
          className={`${JOURNAL_CHIP} border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted`}>
          <span className={JOURNAL_CHIP_THUMB} aria-hidden>
            {category.thumbnailUrl ? <JournalChipThumbnail src={category.thumbnailUrl} />
              : <span className="flex size-full items-center justify-center text-sm font-semibold">{category.name.slice(0, 1)}</span>}
          </span>
          {category.name}
        </Link>
      ))}
    </nav>
  );
}
