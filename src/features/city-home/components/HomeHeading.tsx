/** One typography for the title of every section: home blocks and section pages. */
export const SECTION_TITLE_CLASS = "m-0 text-balance text-[21px] font-semibold leading-tight tracking-[-0.015em] text-[#141210] lg:text-2xl";

export function HomeHeading({ children }: { children: React.ReactNode }) {
  return <h2 className={SECTION_TITLE_CLASS}>{children}</h2>;
}
