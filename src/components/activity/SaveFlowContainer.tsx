"use client";

import * as React from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { DESKTOP_MEDIA } from "@/components/ui/overlay-layout";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ModalBackButton } from "@/components/ui/modal-close-button";
import { cn } from "@/lib/utils";

export type SaveFlowContainerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  title?: string;
  /** Стрелка «Назад» в шапке окна, напротив крестика. */
  onBack?: () => void;
  /** Фиксирует высоту Dialog чтобы не прыгала при смене фаз */
  fixedHeight?: boolean;
  /** false — фаза сама рендерит свою (inline) кнопку закрытия, контейнерная не нужна */
  showCloseButton?: boolean;
};

/**
 * Адаптивный контейнер для save flow.
 * 
 * Desktop: Dialog (modal)
 * Mobile: Sheet (full-screen bottom sheet)
 * 
 * ВАЖНО: Контейнер определяется один раз при монтировании и не переключается.
 * Это предотвращает двойное открытие при hydration.
 */
export function SaveFlowContainer({
  open,
  onOpenChange,
  children,
  title = "Сохранить активность",
  fixedHeight = false,
  showCloseButton = true,
  onBack,
}: SaveFlowContainerProps) {
  // Та же высота и отступ, что у крестика окна.
  const back = onBack ? <ModalBackButton onClick={onBack} className="absolute left-4 top-4" /> : null;
  const isDesktop = useMediaQuery(DESKTOP_MEDIA);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);

  // Don't render anything until after hydration — prevents Sheet + Dialog
  // mounting simultaneously when isDesktop flips from false → true.
  if (!mounted) return null;

  // Desktop: Dialog
  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="z-[80] sm:max-w-md p-0 gap-0 overflow-hidden rounded-3xl border-neutral-200"
          showCloseButton={showCloseButton}
          aria-describedby={undefined}
          style={{ background: "#FFFFFF" }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {back}
          <div className={cn("overflow-y-auto", fixedHeight ? "h-[520px]" : "")}>{children}</div>
        </DialogContent>
      </Dialog>
    );
  }

  // Mobile: Sheet
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={showCloseButton}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[80] flex max-h-[90vh] w-full flex-col gap-0 overflow-hidden rounded-t-3xl border-t p-0 shadow-2xl",
        )}
        style={{ background: "#FFFFFF", borderTopColor: "rgba(20,18,16,.10)" }}
      >
        {/* Полоска лежит поверх и не сдвигает шапку относительно крестика. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1.5 z-10 flex justify-center">
          <div className="h-1 w-10 rounded-full" style={{ background: "rgba(20,18,16,.18)" }} />
        </div>
        <SheetTitle className="sr-only">{title}</SheetTitle>
        {back}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        <div className="h-[env(safe-area-inset-bottom)] shrink-0" />
      </SheetContent>
    </Sheet>
  );
}
