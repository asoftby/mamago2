"use client";

import { AuthForm } from "@/components/auth/AuthForm";
import { ModalBackButton } from "@/components/ui/modal-close-button";
import { cn } from "@/lib/utils";

export interface CompactSaveAuthPanelProps {
  title: string;
  subtitle: string;
  onAuthSuccess?: () => void | Promise<void>;
  nextHref?: string;
  skipRedirect?: boolean;
  onBack?: () => void;
  /** Закрыть весь flow (показывается крестик внутри карточки) */
  onClose?: () => void;
  resetKey?: string | number;
  className?: string;
  embedded?: boolean;
  /** Что сохраняем — показывается под заголовком. */
  cover?: React.ReactNode;
}

/** `AuthForm` для встраивания в сценарии сохранения: вид и логика входа — только там. */
export function CompactSaveAuthPanel({
  nextHref = "",
  skipRedirect = false,
  onBack,
  onClose,
  resetKey,
  className,
  embedded = false,
  ...form
}: CompactSaveAuthPanelProps) {
  return (
    <div className={cn("w-full", className)}>
      {onBack ? <ModalBackButton onClick={onBack} className="mb-4" /> : null}
      <AuthForm
        key={resetKey}
        {...form}
        open
        nextHref={nextHref}
        deferNavigation={skipRedirect}
        embedded={embedded}
        hideCloseButton={embedded || !onClose}
        onRequestClose={() => onClose?.()}
      />
    </div>
  );
}
