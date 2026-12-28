"use client";

import { useState } from "react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { cn } from "@/lib/utils";

/** Кнопка «Подключить PRO» / «Пополнить»: открывает одно окно с заявкой на счёт. */
export function BillingAction({ label, title, primary, initiallyOpen = false, children }: {
  label: string;
  title: string;
  primary?: boolean;
  initiallyOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={cn("mt-4 h-12 w-full rounded-full text-[16px] font-semibold", primary ? "bg-[#0369A1] text-white" : "bg-white text-[#0369A1]")}>
        {label}
      </button>
      <ResponsiveOverlay open={open} onOpenChange={setOpen} a11yTitle={title} title={title} heightMode="content"
        dialogContentClassName="sm:max-w-md bg-[#FBF8F4]" sheetContentClassName="bg-[#FBF8F4]" bodyClassName="px-4 pb-6 pt-4">
        {open ? children : null}
      </ResponsiveOverlay>
    </>
  );
}
