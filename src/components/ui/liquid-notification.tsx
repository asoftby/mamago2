"use client";

import { CheckIcon, CloseIcon, WarningIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

export type LiquidNotificationVariant =
  | "success"
  | "error"
  | "warning"
  | "info"
  | "brand";

const VARIANT = {
  success: { circle: "bg-[#1E7A46]", Icon: CheckIcon },
  error: { circle: "bg-[#B42318]", Icon: CloseIcon },
  warning: { circle: "bg-[#A84A22]", Icon: WarningIcon },
  info: { circle: "bg-[#5C544B]", Icon: CheckIcon },
  brand: { circle: "bg-[#5C544B]", Icon: CheckIcon },
} as const;

export type LiquidNotificationProps = {
  variant: LiquidNotificationVariant;
  title: string;
  icon?: React.ReactNode;
  description?: string;
  descriptionClassName?: string;
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * Быстрое уведомление «жидкое стекло»: значок, текст и одно действие справа.
 * Используется `src/lib/toast` и UI Lab.
 */
export function LiquidNotification({
  variant,
  title,
  icon,
  description,
  descriptionClassName,
  actionLabel,
  onAction,
}: LiquidNotificationProps) {
  const { circle, Icon } = VARIANT[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className="mx-auto flex min-h-16 w-full max-w-[420px] items-center gap-3 rounded-[24px] border border-white/70 bg-white/70 px-4 py-3 shadow-[0_10px_32px_rgba(20,18,16,0.16),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl backdrop-saturate-150"
    >
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", icon == null && [circle, "text-white"])}>
        {icon ?? <Icon className="size-4" />}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-snug text-[#141210]">{title}</p>
        {description ? <p className={cn("mt-0.5 text-[13px] leading-snug text-[#5C544B]", descriptionClassName)}>{description}</p> : null}
      </div>

      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="min-h-11 shrink-0 cursor-pointer rounded-full px-2 text-[15px] font-semibold text-[#A84A22] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
