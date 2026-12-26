"use client";

import {
  mobileSheetShellBase,
} from "@/components/ui/overlay-layout";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { NotificationsMenuContent } from "@/components/site/header/NotificationsMenuContent";

export type NotificationsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stream?: "user" | "business";
  pageHref?: string;
  onNotificationRead?: () => void;
};

/**
 * Мобильная оболочка: bottom sheet почти на весь экран. На десктопе вместо неё Popover.
 * Показывает ВСЕ уведомления, доступные пользователю.
 */
export function NotificationsModal({
  open,
  onOpenChange,
  stream = "user",
  pageHref,
  onNotificationRead,
}: NotificationsModalProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={cn(
          mobileSheetShellBase,
          "!h-[94dvh] rounded-t-[28px] z-[60] gap-0 p-0",
        )}
      >
        <SheetTitle className="sr-only">Уведомления</SheetTitle>
        <NotificationsMenuContent
          open={open}
          stream={stream}
          pageHref={pageHref}
          onNotificationRead={onNotificationRead}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
