import type { ArticleTocBranch } from "@/lib/article/articleHeadingAnchors";

/** Оглавление без заголовка: только разделы статьи, всегда открыто. */
export function ArticleInlineToc({ branches }: { branches: ArticleTocBranch[] }) {
  if (branches.length === 0) return null;
  return (
    <nav aria-label="Содержание статьи" className="not-prose my-8 max-w-[720px] font-sans md:my-10">
      <ul className="!m-0 !list-none !p-0">
        {branches.map((branch) => (
          <li key={branch.entry.id} className="!m-0 !list-none !p-0 first:[&>a]:pt-0">
            <a href={`#${branch.entry.anchorId}`} className="flex gap-3 py-2 text-base leading-snug !text-[#141210] !no-underline">
              <span aria-hidden="true" className="mt-[9px] size-1.5 shrink-0 rounded-full bg-[#E86A3A]" />
              <span className="min-w-0 underline decoration-[#141210]/25 decoration-dotted decoration-1 underline-offset-[5px]">{branch.entry.text}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
