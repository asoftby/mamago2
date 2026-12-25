"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BusinessBackButton } from "./BusinessBackButton";
import { buildBusinessCabinetNavModel } from "@/lib/business/cabinetCrumbs";

/**
 * Shared Back + breadcrumb row for every protected business cabinet screen.
 * Lives in BusinessShell so pages without BusinessSectionHeader still get it.
 */
export function BusinessCabinetNav() {
  const pathname = usePathname() ?? "";
  const { showBack, crumbs } = buildBusinessCabinetNavModel(pathname);

  // The dashboard is the root: a lone «Кабинет» crumb says nothing.
  if (!showBack) return null;

  return (
    // Если у экрана есть свой заголовок, «назад» стоит в одной строке с ним (BusinessSectionHeader).
    <div className="flex items-center gap-3 [main:has([data-business-title])_&]:max-md:hidden">
      <span className="[main:has([data-business-title])_&]:hidden">
        <BusinessBackButton />
      </span>
      <nav
        aria-label="Хлебные крошки"
        className="hidden min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground md:flex"
      >
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <span key={`${crumb.label}-${index}`} className="contents">
              {index > 0 ? (
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground/70"
                  aria-hidden
                />
              ) : null}
              {crumb.href && !isLast ? (
                <Link
                  href={crumb.href}
                  className="shrink-0 transition-colors hover:text-foreground"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className="line-clamp-1"
                  aria-current={isLast ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </span>
          );
        })}
      </nav>
    </div>
  );
}
