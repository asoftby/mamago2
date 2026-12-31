/** One typography for the title of every section: home blocks and section pages. */
export const SECTION_TITLE_CLASS = "t-page m-0 text-balance text-[#141210]";

export const BLOCK_TITLE_CLASS = "t-section m-0 text-balance text-[#141210]";

export function HomeHeading({ children }: { children: React.ReactNode }) {
  return <h2 className={BLOCK_TITLE_CLASS}>{children}</h2>;
}
