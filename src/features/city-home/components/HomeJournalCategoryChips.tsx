import Link from "next/link";
import { JournalChipThumbnail } from "@/components/journal/JournalChipThumbnail";
import type { CityBlogCategory } from "@/server/article/cityBlogCategories";
import { JOURNAL_CHIP, JOURNAL_CHIP_IDLE, JOURNAL_CHIP_THUMB } from "@/components/journal/journalCategoryChipStyles";

/** Home-only presentation of the same live categories and pill styling as BlogPersistentNav. */
export function HomeJournalCategoryChips({ citySlug, categories }: {
  citySlug: string;
  categories: CityBlogCategory[];
}) {
  if (categories.length === 0) return null;
  return (
    <nav aria-label="Категории журнала" className="no-scrollbar mb-3 flex w-full gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none]">
      {categories.map(category => (
        <Link key={category.id} href={`/${citySlug}/blog/category/${category.slug}`}
          className={`${JOURNAL_CHIP} ${JOURNAL_CHIP_IDLE}`}>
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
