"use client";

import { useState } from "react";
import { AccountPage } from "@/components/account/AccountPage";
import { AccountRow } from "@/components/account/AccountRow";
import { ProfileLogout } from "@/components/account/ProfileLogout";
import { CABINET_TILE } from "@/components/account/CabinetTiles";
import { PROFILE_GROUP, ProfileCabinets } from "@/components/account/ProfileCabinets";
import { useProfileUser } from "@/components/account/ProfileUserContext";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { QuestionIcon, SettingsIcon, WalletIcon } from "@/components/icons/solar";
import { useProfileDropdownHandlers } from "@/lib/account/useProfileDropdownHandlers";
import { formatPrice } from "@/lib/formatters/format-price";
import { buildAdminPath, buildBusinessPath } from "@/lib/routing/surface";

/** «Профиль» бизнеса и админа — того же вида, что личный. */
export function WorkProfile({ surface }: { surface: "business" | "admin" }) {
  const user = useProfileUser();
  const [loggingOut, setLoggingOut] = useState(false);
  const handlers = useProfileDropdownHandlers({ user: user ?? undefined, loggingOut, setLoggingOut, closeMenu: () => {} });
  if (!user) return null;

  const business = surface === "business";
  const name = (business ? user.businessName : user.displayName)?.trim() || user.email.split("@")[0];
  const balance = user.businessBalanceBYN;
  const rows = business
    ? [
        { href: buildBusinessPath("/settings"), label: "Настройки", Icon: SettingsIcon },
        { href: buildBusinessPath("/support"), label: "Поддержка", Icon: QuestionIcon },
      ]
    : user.role === "ADMIN"
      ? [{ href: buildAdminPath("/settings"), label: "Настройки", Icon: SettingsIcon }]
      : [];

  return (
    <AccountPage
      title={<span data-business-title>Профиль</span>}
      className={business ? "-mt-2 max-w-xl px-2 py-0 sm:px-2 lg:px-2" : "max-w-xl px-6 py-3 sm:px-6 lg:px-6"}
    >
      <div className="flex min-h-[60px] items-center gap-4">
        <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-[22px] font-semibold ${business ? "bg-sky-100 text-sky-900" : "bg-[#ECE9E4] text-[#4A453F]"}`}>
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-[17px] font-semibold text-[#141210]">{name}</span>
          <span className="block truncate text-[14px] text-[#6F675F]">{user.email}</span>
        </span>
      </div>

      <div className={PROFILE_GROUP}>
        {business && typeof balance === "number" ? (
          <button type="button" className={`${CABINET_TILE} mb-2 bg-[#E0F2FE] text-[#075985]`} onClick={handlers.onGoToBusinessBilling}>
            <WalletIcon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              Баланс {renderCurrencyText(formatPrice(balance, { hideZero: false }), { iconSize: "sm" })}
            </span>
            <span className="shrink-0 rounded-full bg-[#0369A1] px-3 py-1.5 text-[13px] text-white">Пополнить</span>
          </button>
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
