import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";

/** A titled block of the event page. */
export function EventBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className={`mb-3.5 ${BLOCK_HEADING}`}>{title}</h2>
      {children}
    </section>
  );
}
