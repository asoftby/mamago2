"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ACCOUNT_DROPDOWN_WIDTH_CLASS } from "@/components/account/accountDropdownTokens";
import { cn } from "@/lib/utils";

export type AccountDropdownSurfaceProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  narrow: boolean;
  trigger: React.ReactNode;
  children: React.ReactNode;
};

/**
 * Единая оболочка: Popover (desktop) или bottom Sheet (mobile / narrow).
 */
export function AccountDropdownSurface({
  open,
  onOpenChange,
  narrow,
  trigger,
  children,
}: AccountDropdownSurfaceProps) {
  if (narrow) {
    return (
      <>
        <div onClick={() => onOpenChange(true)}>{trigger}</div>
        <BottomSheet
          open={open}
          onOpenChange={onOpenChange}
          title="Меню аккаунта"
          hideTitle
          showCloseButton={true}
          height="auto"
          className="max-h-[min(90vh,calc(100dvh-1rem))] bg-[#FBF8F4] [&>div]:bg-[#FBF8F4]"
          headerClassName="absolute inset-x-0 top-0 min-h-0 p-0"
        >
          {children}
        </BottomSheet>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={4}
        className={cn(
          "overflow-hidden rounded-2xl border border-[#ECE6DD] bg-[#FBF8F4] p-0 shadow-md",
          ACCOUNT_DROPDOWN_WIDTH_CLASS,
        )}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
