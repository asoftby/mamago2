"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BellIcon } from "@/components/icons/solar";
import { NotificationsModal } from "@/components/business/notifications/NotificationsModal";
import { MobileProfileSheet } from "@/components/mobile/MobileProfileSheet";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { BellBadge, useBellBadge } from "@/components/site/header/BellBadge";
import { useResolvedEventDetail } from "@/contexts/PublicationIntentContext";
import { resolveMobileBottomSlot } from "@/lib/mobile/bottomSlot";

/**
 * Сервисные действия верхнего ряда хедера: 🔔 уведомления и 👤 профиль, цели 44px.
 * Где есть нижний бар, профиль живёт только в нём.
 * Колокольчик — только для авторизованных (у гостя нет уведомлений).
 */
export function MobileHeaderActions() {
  const pathname = usePathname();
  const family = useFamilyPersona();
  const resolvedEventDetail = useResolvedEventDetail(pathname);
  const hasBottomBar = resolveMobileBottomSlot(pathname, resolvedEventDetail) === "plan";
  const isAuthenticated = !family?.loading && !!family?.menuUser;
  const bell = useBellBadge();
  const [activeSheet, setActiveSheet] = useState<null | "notifications" | "profile">(null);

  const isNotificationsActive = activeSheet === "notifications";
  const isMeHubOrProfileSection =
    pathname === "/me" ||
    (pathname.startsWith("/me/") &&
      !pathname.startsWith("/me/plan") &&
      !pathname.startsWith("/me/day"));
  const isProfileActive =
    activeSheet === "profile" ||
    isMeHubOrProfileSection ||
    pathname.startsWith("/business") ||
    pathname.startsWith("/admin");

  return (
    <div className="pointer-events-auto flex shrink-0 items-center gap-2">
      {isAuthenticated && (
        <button
          type="button"
          aria-label={bell.label}
          aria-expanded={isNotificationsActive}
          onClick={() => setActiveSheet("notifications")}
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
        >
          <BellIcon className="h-[25px] w-[25px]" />
          <BellBadge count={bell.count} className="right-0.5 top-0.5" />
        </button>
      )}
      {isAuthenticated && (
        <NotificationsModal
          open={isNotificationsActive}
          onOpenChange={(open) => setActiveSheet(open ? "notifications" : null)}
          onNotificationRead={() => {
            void bell.refreshUnreadCount();
          }}
        />
      )}
      {!hasBottomBar && (
        <MobileProfileSheet
          open={activeSheet === "profile"}
          onOpenChange={(open) => setActiveSheet(open ? "profile" : null)}
          isProfileActive={isProfileActive}
          compact
          chrome="dark"
        />
      )}
    </div>
  );
}
