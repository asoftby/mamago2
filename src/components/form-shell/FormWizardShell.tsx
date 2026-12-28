"use client";

import { useSearchParams } from "next/navigation";
import type { ContentEditorSurface } from "@/lib/content-editor/types";
import { cn } from "@/lib/utils";

interface FormWizardShellProps {
  children: React.ReactNode;
  surface: ContentEditorSurface;
  className?: string;
}

/**
 * Outer frame for multi-step entity editors: background + full-height column.
 * Цвет зависит от того, откуда открыли: из кабинета — синий, из админки — тёмно-серый
 * (см. data-editor в globals.css). Из админки редактор открывают и с `?returnTo=/admin…`.
 */
export function FormWizardShell({ children, surface, className }: FormWizardShellProps) {
  const returnTo = useSearchParams()?.get("returnTo");
  const fromAdmin = surface === "admin" || Boolean(returnTo?.startsWith("/admin"));
  return (
    <div data-editor={fromAdmin ? "admin" : "business"} className={cn("min-h-screen bg-muted/40", className)}>
      {children}
    </div>
  );
}
