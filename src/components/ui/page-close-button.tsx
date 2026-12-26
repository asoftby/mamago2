"use client";

import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

interface PageCloseButtonProps {
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Единый full-page close/back affordance для auth/onboarding экранов.
 * По умолчанию: history.back(), а если истории нет — fallback на href.
 */
export function PageCloseButton({
  href = "/",
  onClick,
  ariaLabel = "Закрыть",
  className,
}: PageCloseButtonProps) {
  const router = useRouter();

  function handleClick() {
    if (onClick) {
      onClick();
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(href);
  }

  return (
    <ModalCloseButton
      type="button"
      size="touch"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={cn("absolute left-5 top-5", className)}
    />
  );
}
