"use client";

import { useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import Link from "next/link";
import { BoltIcon, GalleryIcon } from "@/components/icons/solar";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { BoostLauncher } from "@/components/business/promotion/BoostLauncher";
import { PublicationBoostActiveButton } from "@/components/business/shared/PublicationBoostActiveUi";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]";
/** Невидимый слой на всю строку: нажатие открывает главное, кнопки лежат выше него. */
const COVER = `absolute inset-0 ${FOCUS}`;
const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" };
const TONE = { success: "text-[#1E7A46]", muted: "text-[#6F675F]", alert: "text-[#9B1C31]" };

export type PublicationRowStatus = { label: string; tone: keyof typeof TONE };

/** «Активно · 28 декабря» — одинаково в строке и в шапке окна действий. */
export function PublicationStatusLine({ status, meta }: { status: PublicationRowStatus; meta?: string | null }) {
  return (
    <span className="block truncate text-[13px] text-[#6F675F]">
      <span className={`font-medium ${TONE[status.tone]}`}>{status.label}</span>
      {meta ? ` · ${meta}` : null}
    </span>
  );
}

/** Единая строка публикации в кабинете бизнеса: обложка, название, статус, кнопки. */
export function PublicationRow({
  id,
  title,
  coverUrl,
  status,
  meta,
  open,
  children,
  menu,
}: {
  id?: string;
  title: string;
  coverUrl: string | null;
  status: PublicationRowStatus;
  meta?: string | null;
  /** Что происходит по нажатию на строку: действие или переход. */
  open: { label: string } & ({ onClick: () => void } | { href: string; newTab?: boolean });
  /** Кнопки под названием. */
  children?: ReactNode;
  /** Кнопка «⋯» справа. */
  menu?: ReactNode;
}) {
  return (
    <div id={id} className="relative py-3">
      {"href" in open
        ? <Link href={open.href} aria-label={open.label} className={COVER} {...(open.newTab ? NEW_TAB : {})} />
        : <button type="button" onClick={open.onClick} aria-label={open.label} className={COVER} />}
      <span className="flex items-center gap-3">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F6F1E9]">
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- обложка бывает с любого источника
            <img src={coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <GalleryIcon className="h-6 w-6 text-[#6F675F]" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[16px] font-semibold text-[#141210] ${menu ? "pr-11" : ""}`}>{title}</span>
          <PublicationStatusLine status={status} meta={meta} />
        </span>
        </span>
        {/* Во всю ширину строки: три кнопки помещаются и на узком телефоне. */}
        {children ? <span className="mt-2 flex flex-wrap items-center gap-2">{children}</span> : null}
        {menu}
      </div>
    );
  }

/** «Продвигать», а пока продвижение идёт — таймер на том же месте. */
export function PublicationPromote({
  target,
  endsAt,
  available,
}: {
  target: { id: string; publicationType: "EVENT" | "OFFER" };
  endsAt: Date | string | null;
  available: boolean;
}) {
  if (endsAt) return <PublicationBoostActiveButton endsAt={endsAt} className="h-9 min-h-9 flex-none rounded-full sm:min-h-9" />;
  if (!available) return null;
  return (
    <BoostLauncher target={target} className={`relative z-10 gap-1.5 ${DASHBOARD_PILL}`}>
      <BoltIcon className="h-4 w-4" />
      Продвигать
    </BoostLauncher>
  );
}

export type PublicationMenuItem = { label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; danger?: boolean; disabled?: boolean } & ({ href: string; newTab?: boolean } | { onClick: () => void });

/** Редкие действия строки: окно снизу. */
export function PublicationMenu({ title, subtitle, items }: { title: string; subtitle?: ReactNode; items: PublicationMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const item = `flex h-14 w-full items-center gap-3 rounded-2xl px-4 text-left text-[16px] font-semibold disabled:opacity-50 ${FOCUS}`;
  return (
    <>
      <button type="button" aria-label={`Действия: ${title}`} onClick={() => setOpen(true)}
        className={`absolute right-0 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full text-[22px] leading-none text-[#6F675F] ${FOCUS}`}>
        ⋯
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle={title} title={title} subtitle={subtitle} heightMode="content">
        <div className="p-2 pb-[max(env(safe-area-inset-bottom),12px)]">
          {items.map((action) => {
            const className = `${item} ${action.danger ? "text-[#9B1C31]" : "text-[#141210]"}`;
            return "href" in action ? (
              <Link key={action.label} href={action.href} className={className} onClick={() => setOpen(false)}
                {...(action.newTab ? NEW_TAB : {})}>
                <action.icon className="h-6 w-6 shrink-0" />
                {action.label}
              </Link>
            ) : (
              <button key={action.label} type="button" disabled={action.disabled} className={className}
                onClick={() => { setOpen(false); action.onClick(); }}>
                <action.icon className="h-6 w-6 shrink-0" />
                {action.label}
              </button>
            );
          })}
        </div>
      </ResponsiveOverlay>
    </>
  );
}
