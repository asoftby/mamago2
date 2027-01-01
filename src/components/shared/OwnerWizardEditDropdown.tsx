"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BODY, HEADING, SheetDialog } from "@/components/activity/sheetUi";
import { PUBLICATION_PRIMARY_ACTION_CLASS } from "@/components/publication-page/publicationStyles";
import { cn } from "@/lib/utils";

export type OwnerWizardEditStep = {
  href: string;
  label: string;
};

/** «Редактировать» для автора и администратора: окно со всеми шагами мастера, чтобы сразу открыть нужный. */
export function OwnerWizardEditDropdown({
  steps,
  className,
  label = "Редактировать",
}: {
  steps: OwnerWizardEditStep[];
  className?: string;
  label?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={cn(PUBLICATION_PRIMARY_ACTION_CLASS, "w-full flex-none bg-[#141210] hover:bg-[#2B2622]", className)}>
        {label}
      </button>
      <SheetDialog open={open} onOpenChange={setOpen} title={label}>
        <div className={BODY}>
          <h2 className={HEADING}>{label}</h2>
          <ul className="mt-4 flex flex-col gap-2">
            {steps.map((step) => (
              <li key={step.href}>
                <Link
                  href={step.href.includes("returnTo=") ? step.href : `${step.href}${step.href.includes("?") ? "&" : "?"}returnTo=${encodeURIComponent(pathname)}`}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-[#F6F1E9] px-4 text-[16px] font-semibold !text-[#141210] !no-underline"
                >
                  <span className="min-w-0">{step.label}</span>
                  <span aria-hidden className="text-[#6F675F]">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </SheetDialog>
    </>
  );
}
