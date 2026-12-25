"use client";

import * as React from "react";
import { CloseIcon } from "@/components/ui/close-icon";
import { ArrowLeftIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

/** Общий вид круглых кнопок в шапке окна: «Назад» и «Закрыть» стоят на одной линии. */
const modalControlClass =
  "inline-flex shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] transition-colors hover:bg-[#ECE6DD] z-[80] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20";

export const ModalCloseButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: "default" | "touch" }
>(function ModalCloseButton({ className, size = "default", ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(modalControlClass, size === "touch" ? "h-11 w-11" : "h-10 w-10", className)}
      aria-label="Закрыть"
      {...props}
    >
      <CloseIcon />
    </button>
  );
});

export function ModalBackButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label="Назад" className={cn(modalControlClass, "h-10 w-10", className)} {...props}>
      <ArrowLeftIcon className="h-5 w-5" />
    </button>
  );
}
