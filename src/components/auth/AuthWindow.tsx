"use client";

import type { ReactNode } from "react";
import { SaveFlowContainer, type SaveFlowContainerProps } from "@/components/activity/SaveFlowContainer";
import { cn } from "@/lib/utils";

/** Поля окна входа: верхний отступ оставляет место под «Назад» и крестик. */
export function AuthWindowBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[68px] has-[[data-auth-cover=bleed]]:pt-0 lg:has-[[data-auth-cover=bleed]]:pt-4", className)}>
      {children}
    </div>
  );
}

/** Единое окно входа: на телефоне — шторка снизу, на десктопе — диалог. */
export function AuthWindow({ children, ...window }: SaveFlowContainerProps) {
  return (
    <SaveFlowContainer {...window}>
      <AuthWindowBody>{children}</AuthWindowBody>
    </SaveFlowContainer>
  );
}
