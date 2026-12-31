"use client";

import Image from "next/image";
import Link from "next/link";
import { JOURNAL_CHIP, JOURNAL_CHIP_THUMB } from "@/components/journal/journalCategoryChipStyles";
import { appendCityQuery } from "@/lib/city/appendCityQuery";
import { isEventsListingPath } from "@/lib/discovery/eventLandings";
import { isCityHubPath } from "@/lib/intent";
import { isJournalListingPath } from "@/lib/journal/journalPaths";
import { cn } from "@/lib/utils";
import { SECTION_LINKS } from "./sectionLinks";

/** The journal chip on white: raised while idle, pushed in when pressed or open. */
const PRESSED = "border-[#E6E1DA] bg-[#FCFBF9] shadow-[inset_0_0_12px_rgba(20,18,16,0.14),inset_0_1px_3px_rgba(20,18,16,0.12)]";
const IDLE =
  "border-[#F1ECE4] bg-white text-[#141210] shadow-[0_4px_10px_rgba(20,18,16,0.09),0_1px_2px_rgba(20,18,16,0.08)] transition-[transform,box-shadow] duration-150 active:scale-[0.96] active:border-[#E6E1DA] active:bg-[#FCFBF9] active:shadow-[inset_0_0_12px_rgba(20,18,16,0.14),inset_0_1px_3px_rgba(20,18,16,0.12)] motion-reduce:transition-none";

/** The open section, "home" on the city page, null where the chips are not shown. */
export function sectionForPath(pathname: string | null): string | null {
  if (isCityHubPath(pathname)) return "home";
  if (isEventsListingPath(pathname)) return "kuda";
  if (isJournalListingPath(pathname)) return "journal";
  const [, section, ...rest] = (pathname ?? "").split("/").filter(Boolean);
  if (section === "classes" && rest.length <= 1) return "classes";
  if (section === "birthday" && rest.length === 0) return "birthday";
  return null;
}

/** Scrolls the row so that the open section is visible. */
function reveal(chip: HTMLAnchorElement | null) {
  if (chip?.parentElement) chip.parentElement.scrollLeft = chip.offsetLeft - 24;
}

/** Section chips under the phone header; the desktop header already lists the sections. */
export function SectionChips({ city, active }: { city: string; active: string }) {
  return (
    <nav aria-label="Разделы" className="relative flex gap-2.5 overflow-x-auto bg-white px-6 pb-4 pt-1 [scrollbar-width:none]">
      {SECTION_LINKS.map((section) => {
        const current = section.id === active;
        return (
          <Link
            key={section.id}
            ref={current ? reveal : undefined}
            aria-current={current ? "page" : undefined}
            href={appendCityQuery(section.href(city), city)}
            className={cn(JOURNAL_CHIP, IDLE, current && PRESSED)}
          >
            <span className={cn(JOURNAL_CHIP_THUMB, "bg-transparent")} aria-hidden="true">
              <Image src={section.image!} alt="" width={26} height={26} />
            </span>
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
