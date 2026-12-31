"use client";

import Link from "next/link";
import { Fragment, useEffect, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons/solar";

export type Crumb = { label: string; href?: string };

// Название открытой карточки (бизнес, пользователь): из адреса его не узнать.
let cardTitle: string | null = null;
const listeners = new Set<() => void>();
function setCardTitle(next: string | null) {
  cardTitle = next;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function useCardTitle() {
  return useSyncExternalStore(subscribe, () => cardTitle, () => null);
}

/** Поставить на странице карточки: её название станет последней крошкой. */
export function CrumbTitle({ title }: { title: string }) {
  useEffect(() => {
    setCardTitle(title);
    return () => setCardTitle(null);
  }, [title]);
  return null;
}

/** Одни крошки на оба кабинета: на телефоне шаг вверх, на десктопе вся цепочка. */
export function CabinetCrumbs({ crumbs, parent, className = "" }: {
  crumbs: Crumb[];
  parent: { label: string; href: string };
  className?: string;
}) {
  return (
    <nav aria-label="Хлебные крошки" className={`min-w-0 text-sm text-[#6F675F] ${className}`}>
      <Link href={parent.href} className="-ml-1 inline-flex min-h-8 items-center gap-1 md:hidden">
        <ChevronLeft className="size-4 shrink-0" aria-hidden />
        {parent.label}
      </Link>
      <ol className="hidden min-w-0 flex-wrap items-center gap-1.5 md:flex">
        {crumbs.map((crumb, index) => (
          <Fragment key={`${crumb.label}-${index}`}>
            {index > 0 ? <ChevronRight className="size-3.5 shrink-0 opacity-70" aria-hidden /> : null}
            <li className="min-w-0 truncate" aria-current={index === crumbs.length - 1 && !crumb.href ? "page" : undefined}>
              {crumb.href ? <Link href={crumb.href} className="transition-colors hover:text-[#141210]">{crumb.label}</Link> : crumb.label}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
