import type { ComponentType, ReactNode, SVGProps } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@/components/icons/solar";
import { BellBadge } from "@/components/site/header/BellBadge";

/** Строка-переход в кабинете: «Профиль» и «Настройки». */
export const ACCOUNT_ROW = "flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl text-left text-[15px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
export const ACCOUNT_ROW_LABEL = "flex min-w-0 items-center gap-4";

export function AccountRow({ href, label, Icon, note, done, value, badge }: {
  href: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Состояние в той же строке: все строки одной высоты. */
  note?: string;
  /** Цвет состояния: зелёный — всё готово, бордовый — требует действия. */
  done?: boolean;
  /** Число или сумма справа, перед стрелкой. */
  value?: ReactNode;
  /** Непрочитанное: тот же значок, что на колокольчике. */
  badge?: number;
}) {
  return (
    <Link href={href} className={ACCOUNT_ROW}
      {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : null)}>
      <span className={ACCOUNT_ROW_LABEL}>
        <Icon className="h-5 w-5 shrink-0" />
        <span className="truncate">
          {label}
          {note ? <span className={`ml-2 text-[14px] font-medium ${done ? "text-[#1E7A46]" : "text-[#9B1C31]"}`}>{note}</span> : null}
        </span>
        {badge ? (
          <>
            <BellBadge count={badge} className="static -ml-2 shrink-0" />
            <span className="sr-only">Непрочитанных: {badge}</span>
          </>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-2 text-[15px] font-normal tabular-nums text-[#6F675F]">
        {value}
        <ChevronRightIcon className="h-5 w-5" />
      </span>
    </Link>
  );
}
