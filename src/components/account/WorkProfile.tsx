"use client";

import { useState } from "react";
import { AccountPage } from "@/components/account/AccountPage";
import { AccountRow } from "@/components/account/AccountRow";
import { ProfileLogout } from "@/components/account/ProfileLogout";
import { CABINET_TILE } from "@/components/account/CabinetTiles";
import { PROFILE_GROUP, ProfileCabinets } from "@/components/account/ProfileCabinets";
import { useProfileUser } from "@/components/account/ProfileUserContext";
import { BillingAction } from "@/components/business/billing/BillingAction";
import { LazyInvoiceRequest } from "@/components/business/billing/LazyInvoiceRequest";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { StarBoldIcon, StarIcon, SettingsIcon, WalletIcon } from "@/components/icons/solar";
import { useProfileDropdownHandlers } from "@/lib/account/useProfileDropdownHandlers";
import { planActionLabel, planLabel } from "@/lib/billing/proTerms";
import { BUSINESS_PROFILE_HREFS, businessNavigation } from "@/lib/business/navigation";
import { formatPrice } from "@/lib/formatters/format-price";
import { buildAdminPath } from "@/lib/routing/surface";

const BALANCE_TILE = `${CABINET_TILE} mb-2 bg-[#E0F2FE] text-[#075985]`;

/** «Профиль» бизнеса и админа — того же вида, что личный. */
export function WorkProfile({ surface, plan, supportUnread }: {
  surface: "business" | "admin";
  /** Только владельцу бизнеса: тариф управляется им. */
  plan?: { name: string; action: string } | null;
  /** Непрочитанные ответы поддержки. */
  supportUnread?: number;
}) {
  const user = useProfileUser();
  const [loggingOut, setLoggingOut] = useState(false);
  const handlers = useProfileDropdownHandlers({ user: user ?? undefined, loggingOut, setLoggingOut, closeMenu: () => {} });
  if (!user) return null;

  const business = surface === "business";
  const name = (business ? user.businessName : user.displayName)?.trim() || user.email.split("@")[0];
  const balance = user.businessBalanceBYN;
  // Те же пункты, что в боковом меню кабинета; оплата — только владельцу.
  const rows = business
    ? businessNavigation.flatMap((item) =>
        item.type === "item" && BUSINESS_PROFILE_HREFS.includes(item.href) && (plan || !item.href.includes("/billing"))
          ? [{ href: item.href, label: item.label, Icon: item.icon, badge: item.href.endsWith("/support") ? supportUnread : undefined }]
          : [])
    : user.role === "ADMIN"
      ? [{ href: buildAdminPath("/settings"), label: "Настройки", Icon: SettingsIcon }]
      : [];
  const balanceLabel = typeof balance === "number" ? (<>
    <WalletIcon className="h-5 w-5 shrink-0" aria-hidden />
    <span className="min-w-0 flex-1">
      Баланс {renderCurrencyText(formatPrice(balance, { hideZero: false }), { iconSize: "sm" })}
    </span>
    <span className="shrink-0 rounded-full bg-[#0369A1] px-3 py-1.5 text-sm text-white">Пополнить</span>
  </>) : null;

  return (
    <AccountPage
      title="Профиль"
      className={business ? "-mt-2 max-w-xl px-2 py-0 sm:px-2 lg:px-2" : "max-w-xl px-6 py-3 sm:px-6 lg:px-6"}
    >
      <div className="flex min-h-[60px] items-center gap-4">
        <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full t-page font-semibold ${business ? "bg-sky-100 text-sky-900" : "bg-[#ECE9E4] text-[#4A453F]"}`}>
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-base font-semibold text-[#141210]">{name}</span>
          <span className="block truncate text-sm text-[#6F675F]">{user.email}</span>
        </span>
      </div>

      <div className={PROFILE_GROUP}>
        {plan ? (
          <BillingAction
            title={planActionLabel(plan)}
            className={`${CABINET_TILE} mb-2 border border-[#E0F2FE] bg-white text-[#141210]`}
            label={<>
              <span className="relative h-5 w-5 shrink-0" aria-hidden>
                <StarBoldIcon className="absolute inset-0 h-5 w-5 text-[#E0F2FE]" />
                <StarIcon className="relative h-5 w-5 text-[#075985]" />
              </span>
              <span className="min-w-0 flex-1">Тариф {planLabel(plan.name)}</span>
              <span className="shrink-0 rounded-full bg-[#E0F2FE] px-3 py-1.5 text-sm text-[#0369A1]">{planActionLabel(plan)}</span>
            </>}
          >
            <LazyInvoiceRequest pro />
          </BillingAction>
        ) : null}
        {business && typeof balance === "number" ? (
          plan ? (
            <BillingAction title="Пополнить баланс" className={BALANCE_TILE} label={balanceLabel}>
              <LazyInvoiceRequest />
            </BillingAction>
          ) : (
            <button type="button" className={BALANCE_TILE} onClick={handlers.onGoToBusinessBilling}>{balanceLabel}</button>
          )
        ) : null}
        <nav aria-label="Разделы профиля">
          {rows.map((row) => <AccountRow key={row.href} {...row} />)}
        </nav>
      </div>

      <ProfileCabinets current={surface} user={user} />

      <div className={PROFILE_GROUP}>
        <ProfileLogout loggingOut={loggingOut} onLogout={handlers.onLogout} />
      </div>
    </AccountPage>
  );
}
