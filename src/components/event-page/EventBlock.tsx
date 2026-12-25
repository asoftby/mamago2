/** A titled block of the event page. */
export function EventBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="mb-3.5 text-[21px] font-semibold tracking-[-0.015em] text-[#141210]">{title}</h2>
      {children}
    </section>
  );
}
