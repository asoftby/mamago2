"use client";

import { formatPrice } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isAccountRowActive } from "@/components/account/accountDropdownTokens";
import type { AccountDropdownHeaderModel, AccountMenuRow } from "@/components/account/types";
import { BuildingsIcon, ChevronRightIcon, ClockIcon, LogoutIcon, WalletIcon } from "@/components/icons/solar";
import { CabinetTiles, type Cabinet } from "@/components/account/CabinetTiles";
import type { AccountMode } from "@/contexts/AccountModeContext";
import { getCurrentBrowserAppContextWithPath } from "@/lib/routing/appContext";

const rowClass =
  "flex min-h-[54px] w-full cursor-pointer items-center gap-3 border-b border-[#EFE9DF] text-left text-[15px] text-[#141210] outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-brand";
const iconClass = "h-5 w-5 shrink-0";

function MenuRow({ row, onNavigate }: { row: AccountMenuRow; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = isAccountRowActive(pathname, row);
  const current = active ? ("page" as const) : undefined;
  const content = (
    <>
      <row.icon className={iconClass} aria-hidden />
      <span className="min-w-0 flex-1">{row.label}</span>
      <ChevronRightIcon className="h-[18px] w-[18px] shrink-0 text-[#8a8179]" />
    </>
  );
  const className = cn(rowClass, active && "font-semibold");

  if (row.type === "link") {
    return (
      <Link href={row.href} className={className} onClick={onNavigate} aria-current={current}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      aria-current={current}
      onClick={() => {
        row.onClick();
        onNavigate?.();
      }}
    >
      {content}
    </button>
  );
}

export type AccountDropdownContentProps = {
  header: AccountDropdownHeaderModel;
  mainItems: AccountMenuRow[];
  mode?: AccountMode;
  onSwitchMode?: (next: AccountMode) => void;
  businessModeAvailable?: boolean;
  /** Есть только у администраторов: добавляет переход в админку. */
  onGoToAdmin?: () => void;
  businessBalanceBYN?: number;
  onTopUpBalance?: () => void;
  ctaBlock?: {
    variant?: "connect" | "pending";
    title: string;
    actionLabel?: string;
    onAction?: () => void;
  };
  /** Для logoutMode `fetch` (по умолчанию) */
  onLogout?: () => void | Promise<void>;
  /** form POST на /api/auth/logout (админка) — onLogout не используется */
  logoutMode?: "fetch" | "form";
  loggingOut?: boolean;
  onNavigate?: () => void;
  /** Нижний sheet: отступ справа под кнопку «Закрыть». Прокидывается из AccountDropdown. */
  sheetLayout?: boolean;
  /**
   * Цвет аватара — как у кнопки профиля: `user` — публика, `admin` — серый, `business` — голубой.
   * @default "user"
   */
  chromeTone?: "user" | "admin" | "business";
};

export function AccountDropdownContent({
  header,
  mainItems,
  mode,
  onSwitchMode,
  businessModeAvailable = false,
  onGoToAdmin,
  businessBalanceBYN,
  onTopUpBalance,
  ctaBlock,
  onLogout,
  logoutMode = "fetch",
  loggingOut,
  onNavigate,
  sheetLayout = false,
  chromeTone = "user",
}: AccountDropdownContentProps) {
  const currentContext =
    typeof window !== "undefined" ? getCurrentBrowserAppContextWithPath() : "personal";

  const current: Cabinet = currentContext === "business" || currentContext === "admin" ? currentContext : "public";
  const targets: Cabinet[] = ["public"];
  if (businessModeAvailable) targets.push("business");
  if (onGoToAdmin) targets.push("admin");
  const otherCabinets = targets.filter((target) => target !== current);

  const openCabinet = (target: Cabinet) => {
    if (target === "admin") onGoToAdmin?.();
    else onSwitchMode?.(target === "business" ? "business" : "personal");
    onNavigate?.();
  };

  const avatarClass =
    chromeTone === "admin"
      ? "bg-[#ECE9E4] text-[#4A453F]"
      : chromeTone === "business"
        ? "bg-sky-100 text-sky-900"
        : "bg-primary/10 text-primary";

  const logoutClass = cn(rowClass, "border-t text-[#9B1C31] disabled:cursor-not-allowed disabled:opacity-60");
  const logoutContent = (
    <>
      <LogoutIcon className={iconClass} />
      {loggingOut ? "Выход…" : "Выйти"}
    </>
  );

  return (
    <div className="flex flex-col bg-[#FBF8F4] px-[18px] pb-3 text-[#141210]">
      <div className={cn("flex items-center gap-3 pt-4", sheetLayout && "min-h-[72px] pr-12")}>
        {header.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={header.avatarUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
        ) : (
          <div
            className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-semibold", avatarClass)}
          >
            {header.displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 break-words text-lg font-semibold leading-6">{header.displayName}</div>
          {header.personaSubtitle ? (
            <div className="truncate text-[13px] text-[#6F675F]">{header.personaSubtitle}</div>
          ) : null}
          <div className="truncate text-[13px] text-[#6F675F]">{header.email}</div>
          {header.roleLabel ? <div className="text-[13px] text-[#6F675F]">{header.roleLabel}</div> : null}
        </div>
      </div>

      <nav className="mt-2 flex flex-col" aria-label="Меню аккаунта">
        {mode === "business" && typeof businessBalanceBYN === "number" ? (
          <button
            type="button"
            className={cn(rowClass, "min-h-[64px]")}
            onClick={() => {
              onTopUpBalance?.();
              onNavigate?.();
            }}
          >
            <WalletIcon className={iconClass} />
            <span className="min-w-0 flex-1">
              <span className="block leading-5">Рекламный баланс</span>
              <span className="block text-lg font-semibold leading-6">
                {renderCurrencyText(formatPrice(businessBalanceBYN, { hideZero: false }), { iconSize: "sm" })}
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-[#F1EBE2] px-3.5 py-2 text-sm font-semibold">Пополнить</span>
          </button>
        ) : null}

        {mainItems.map((row) => (
          <MenuRow key={row.key} row={row} onNavigate={onNavigate} />
        ))}

        {ctaBlock?.actionLabel && ctaBlock.onAction ? (
          <button
            type="button"
            className={rowClass}
            onClick={() => {
              ctaBlock.onAction?.();
              onNavigate?.();
            }}
          >
            <BuildingsIcon className={iconClass} />
            <span className="min-w-0 flex-1">{ctaBlock.actionLabel}</span>
            <ChevronRightIcon className="h-[18px] w-[18px] shrink-0 text-[#8a8179]" />
          </button>
        ) : ctaBlock ? (
          <div className={cn(rowClass, "cursor-default text-[#6F675F]")}>
            <ClockIcon className={iconClass} />
            {ctaBlock.title}
          </div>
        ) : null}

        {otherCabinets.length ? (
          <div className="border-t border-[#EDE9E3] py-3">
            <CabinetTiles compact targets={otherCabinets} onOpen={openCabinet} />
          </div>
        ) : null}

        {logoutMode === "form" ? (
          <form action="/api/auth/logout" method="POST" className="w-full">
            <button type="submit" className={logoutClass}>
              {logoutContent}
            </button>
          </form>
        ) : (
          <button
            type="button"
            disabled={loggingOut}
            className={logoutClass}
            onClick={() => {
              void onLogout?.();
              onNavigate?.();
            }}
          >
            {logoutContent}
          </button>
        )}
      </nav>
    </div>
  );
}
