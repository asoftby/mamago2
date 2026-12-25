/** The one title style of the party builder steps. */
export function StepHeading({ title, lead }: { title: string; lead?: React.ReactNode }) {
  return (
    <header>
      <h1 className="m-0 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210]">{title}</h1>
      {lead && <p className="mt-2.5 max-w-[520px] text-[16px] leading-[1.45] text-[#5C544B]">{lead}</p>}
    </header>
  );
}

export const STEP_SECTION_TITLE = "mb-3 block text-[19px] font-semibold text-[#141210]";

/** Selected = brand orange, the rest cream; same as the session chips of the event page. */
export const stepChipClass = (active: boolean) =>
  `h-[46px] cursor-pointer whitespace-nowrap rounded-full px-[18px] text-[15px] font-medium transition-colors ${active ? "bg-primary text-white" : "bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]"}`;
