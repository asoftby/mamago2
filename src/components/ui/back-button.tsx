"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons/solar";
import { canUseHistoryBack } from "@/hooks/useSmartBack";
import { cn } from "@/lib/utils";

/**
 * Canonical product back control: circular white surface, thin grey border,
 * ArrowLeft only. Visible text labels are not part of this control — use
 * `aria-label` for accessibility.
 */
export function getBackButtonClassName(className?: string) {
  return cn(
    "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
    "border border-neutral-200 bg-white text-neutral-600",
    "transition-colors hover:bg-neutral-50 hover:text-neutral-900",
    "cursor-pointer touch-manipulation",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20",
    "active:scale-[0.96] active:transition-transform",
    className,
  );
}

export function BackButtonIcon({ className }: { className?: string }) {
  return (
    <ArrowLeftIcon className={cn("h-5 w-5", className)} />
  );
}

/**
 * «Назад» возвращает туда, откуда пришли. `href` остаётся запасным адресом:
 * прямой заход по ссылке, открытие в новой вкладке, работа без JavaScript.
 */
export function useBackLink(onClick?: React.MouseEventHandler<HTMLAnchorElement>) {
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!canUseHistoryBack()) return;
    event.preventDefault();
    window.history.back();
  };
}

type SharedProps = {
  "aria-label"?: string;
  className?: string;
};

type AsButtonProps = SharedProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "className" | "type"> & {
    href?: undefined;
  };

type AsLinkProps = SharedProps & {
  href: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
};

export type BackButtonProps = AsButtonProps | AsLinkProps;

function ariaLabelFromProps(ariaLabel: string | undefined): string {
  return ariaLabel?.trim() || "Назад";
}

export function BackButton({
  "aria-label": ariaLabel,
  className,
  href,
  ...props
}: BackButtonProps) {
  const label = ariaLabelFromProps(ariaLabel);
  const classes = getBackButtonClassName(className);
  const icon = <BackButtonIcon />;
  const backLink = useBackLink(typeof href === "string" ? (props as AsLinkProps).onClick : undefined);

  if (typeof href === "string") {
    return (
      <Link href={href} aria-label={label} className={classes} onClick={backLink}>
        {icon}
      </Link>
    );
  }

  const buttonProps = props as AsButtonProps;
  return (
    <button type="button" aria-label={label} className={classes} {...buttonProps}>
      {icon}
    </button>
  );
}
