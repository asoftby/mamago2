import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";

/**
 * Presentation only. Callers own media mapping, decision content, refs and actions.
 * With `details`: phone order is media → heading → decision → details; on desktop
 * details sit under the media and the decision column stays in view.
 */
export function PublicationHeroLayout({ media, decision, heading, details }: { heading?: ReactNode; media: ReactNode; decision: ReactNode; details?: ReactNode }) {
  if (details) {
    return (
      <section className="pb-12">
        <Container>
          <div className="mx-auto grid max-w-[1136px] grid-cols-1 gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_480px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-y-0">
            <div className="min-w-0 empty:hidden lg:col-start-1 lg:row-start-1">{media}</div>
            <div className="min-w-0 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:max-h-[calc(100vh-48px)] lg:overflow-y-auto lg:[scrollbar-width:none]">
              {heading}
              {decision}
            </div>
            <div className="min-w-0 lg:col-start-1 lg:row-start-2">{details}</div>
          </div>
        </Container>
      </section>
    );
  }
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
