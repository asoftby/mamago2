import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";

/** Presentation only. Callers own media mapping, decision content, refs and actions. */
export function PublicationHeroLayout({ media, decision, heading }: { heading?: ReactNode; media: ReactNode; decision: ReactNode }) {
  return (
    <section className="pt-4 pb-14 lg:pt-12">
      <Container>
        <div className={heading ? "grid grid-cols-1 gap-5 lg:grid-cols-[440px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-14" : "grid grid-cols-1 gap-10 lg:grid-cols-[440px_1fr] lg:gap-14 lg:items-start"}>
          <div className={heading ? "min-w-0 empty:hidden lg:col-start-1 lg:row-start-1 lg:row-span-2" : undefined}>{media}</div>
          {heading && <div className="min-w-0 lg:col-start-2 lg:row-start-1">{heading}</div>}
          {decision}
        </div>
      </Container>
    </section>
  );
}
