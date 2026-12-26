import type { EventLanding } from "@/lib/discovery/eventLandings";
import { HomeEventsQuickChips } from "./HomeSectionQuickChips";
import { HorizontalCardRow } from "./HorizontalCardRow";
import { SectionArrowLink } from "./SectionArrowLink";
import { HomeHeading } from "./HomeHeading";

/** Heading, date chips and the card row: one frame for guest, personal and loading states. */
export function HomeEventsSection({ title, citySlug, blockedLandings, status, onAllClick, children }: {
  title: string;
  citySlug: string;
  blockedLandings?: readonly EventLanding[];
  /** Empty or error message shown instead of cards. */
  status?: React.ReactNode;
  onAllClick?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <section className="mt-11 lg:mt-16">
      <HorizontalCardRow
        headerTitle={<HomeHeading>{title}</HomeHeading>}
        navLeading={<SectionArrowLink href={`/${citySlug}/events`} label="Открыть афишу" onClick={onAllClick} />}
        underHeader={<div className="mb-1.5"><HomeEventsQuickChips citySlug={citySlug} blockedLandings={blockedLandings} /></div>}
      >
        {children}
      </HorizontalCardRow>
      {status}
    </section>
  );
}
