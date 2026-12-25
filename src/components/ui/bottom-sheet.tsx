"use client";

import * as React from "react";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  /** Скрыть заголовок визуально (но оставить для screen readers) */
  hideTitle?: boolean;
  /** Показать кнопку закрытия в хедере */
  showCloseButton?: boolean;
  /** Высота sheet (по умолчанию 85dvh) */
  height?: string;
  /** Дополнительные классы для контента */
  className?: string;
  /** Дополнительные классы для хедера */
  headerClassName?: string;
  /** Дополнительные классы затемнения */
  overlayClassName?: string;
  /** Контент хедера (если нужен кастомный) */
  headerContent?: React.ReactNode;
  children: React.ReactNode;
  /** Dismissible (можно ли закрыть свайпом/кликом вне) */
  dismissible?: boolean;
}

export function BottomSheet({
  open,
  onOpenChange,
  title = "Заголовок",
  hideTitle = false,
  showCloseButton = true,
  height = "85dvh",
  className,
  headerClassName,
  overlayClassName,
  headerContent,
  children,
  dismissible = true,
}: BottomSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={cn("flex flex-col gap-0 rounded-t-3xl bg-white p-0 md:mx-auto md:max-w-md", className)}
        style={{ height }}
        showCloseButton={false}
        dismissible={dismissible}
        overlayClassName={overlayClassName}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        
        {/* Unified Header */}
        <div
          className={cn(
            "relative flex flex-shrink-0 items-center rounded-t-3xl bg-white px-5 pb-2 pt-5",
            !headerContent && "min-h-[60px]",
            headerClassName
          )}
        >
          {headerContent ? (
            headerContent
          ) : (
            <>
              {!hideTitle && (
                <h3 className="pr-12 text-[22px] font-semibold leading-8 text-[#141210]">{title}</h3>
              )}
              {showCloseButton && (
                <ModalCloseButton
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="absolute right-4 top-4"
                  aria-label="Закрыть"
                />
              )}
            </>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto bg-white pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
