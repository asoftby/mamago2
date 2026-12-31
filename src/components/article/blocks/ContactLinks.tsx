"use client";

import type { ReactNode } from "react";
import { MoreHorizontal } from "@/components/icons/solar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type ContactLink = { href: string; label: string; detail: string; icon: ReactNode };

/** Столько кругов помещается в один ряд на телефоне. */
const MAX_CIRCLES = 5;
const ROUND = "flex size-11 shrink-0 items-center justify-center rounded-full bg-white !text-[#141210] !no-underline transition-colors hover:bg-[#ECE6DD]";

const external = (href: string) => (href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noreferrer" });

/** Сайт, почта и соцсети: круглыми значками, а лишние — под «тремя точками». */
export function ContactLinks({ links }: { links: ContactLink[] }) {
  const fits = links.length <= MAX_CIRCLES;
  const shown = fits ? links : links.slice(0, MAX_CIRCLES - 1);
  const rest = links.slice(shown.length);
  return (
    <div className="flex justify-center gap-2">
      {shown.map((link, index) => (
        <a key={`${link.href}-${index}`} href={link.href} {...external(link.href)} title={link.detail} aria-label={link.label} className={ROUND}>
          {link.icon}
        </a>
      ))}
      {rest.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Ещё ссылки: ${rest.length}`} className={ROUND}>
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52 max-w-[min(20rem,calc(100vw-2rem))] rounded-2xl p-1.5 font-sans">
            {rest.map((link, index) => (
              <a key={`${link.href}-${index}`} href={link.href} {...external(link.href)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] !text-[#141210] !no-underline hover:bg-[#F6F1E9]">
                {link.icon}
                <span className="min-w-0 truncate">{link.detail}</span>
              </a>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
