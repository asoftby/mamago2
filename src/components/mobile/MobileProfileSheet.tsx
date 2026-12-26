"use client";

import { useState } from "react";
import { NavUserIcon } from "@/components/icons/NavUserIcon";
import type { AccountMenuUser } from "@/lib/account/types";
import { DefaultAuthModal } from "@/components/auth/DefaultAuthModal";
import { MobileMenuSheet } from "@/components/mobile/MobileMenuSheet";
import { ProfileMenuContent } from "@/components/site/header/ProfileMenuContent";
import { useAccountMode } from "@/contexts/AccountModeContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { notifyAuthStateChanged } from "@/lib/auth/client";
import { cn } from "@/lib/utils";
import { resolveHasBusinessProfile } from "@/lib/account/isBusinessAccountRole";
import { accountProfileTriggerLetter } from "@/lib/account/userInitials";
import { useProfileDropdownHandlers } from "@/lib/account/useProfileDropdownHandlers";
import { useCurrentPath } from "@/hooks/useCurrentPath";
import {
  getNavIconButtonClassName,
  type NavIconChrome,
  type NavIconVariant,
} from "@/components/mobile/NavIconButton";

export type MobileProfileSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isProfileActive: boolean;
  profileBadgeCount?: number;
  profileAvatarUrl?: string | null;
  compact?: boolean;
  chrome?: NavIconChrome;
  variant?: NavIconVariant;
  /** Own look for the button (the bottom bar tab); the menu and sign-in behaviour stay the same. */
  trigger?: { className: string; children: React.ReactNode };
};

export function MobileProfileSheet({
  open,
  onOpenChange,
  isProfileActive,
  profileBadgeCount = 0,
  profileAvatarUrl,
  compact = false,
  chrome = "light",
  variant = "pill",
  trigger,
}: MobileProfileSheetProps) {
  const { mode, hydrated } = useAccountMode();
  const family = useFamilyPersona();
  const user: AccountMenuUser | null | undefined = family
    ? family.loading
      ? undefined
      : family.menuUser
    : undefined;

  const [guestAuthOpen, setGuestAuthOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const currentPath = useCurrentPath();

  const handlers = useProfileDropdownHandlers({
    user,
    loggingOut,
    setLoggingOut,
    closeMenu: () => onOpenChange(false),
  });

  const resolvedProfileAvatar = profileAvatarUrl ?? user?.avatarUrl ?? undefined;
  const profileLetter =
    user != null ? accountProfileTriggerLetter(user.displayName, user.email) : null;
  const showBadge = profileBadgeCount > 0;
  const size = compact ? "compact" : "default";
  const bare = variant === "bare";

  // Header floating chrome is a white pill (`MOBILE_FLOATING_CHROME`), even when
  // callers pass chrome="dark" — never use white letter text on that surface.
  const letterInner = profileLetter ? (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold uppercase transition-colors duration-200",
        bare
          ? "h-[52px] w-[52px] text-base"
          : compact
            ? "h-8 w-8 text-[12px]"
            : "h-[37px] w-[37px] text-[13px]",
        isProfileActive
          ? "bg-[#EF8759]/15 text-[#C24E22]"
          : "bg-neutral-100/95 text-neutral-700",
      )}
      aria-hidden
    >
      {profileLetter}
    </span>
  ) : null;

  const inner = trigger ? trigger.children : resolvedProfileAvatar ? (
    // eslint-disable-next-line @next/next/no-img-element -- remote avatar URLs may be arbitrary
    <img
      src={resolvedProfileAvatar}
      alt=""
      className={cn(
        "rounded-full object-cover ring-1",
        chrome === "dark" ? "ring-neutral-500/30" : "ring-black/[0.06]",
        bare ? "h-[52px] w-[52px]" : compact ? "h-8 w-8" : "h-[37px] w-[37px]",
      )}
    />
  ) : letterInner ? (
    letterInner
  ) : bare || chrome === "dark" ? (
    <NavUserIcon
      className={cn(
        "h-5 w-5 transition-colors duration-200",
        isProfileActive ? "text-[#C24E22]" : "text-gray-400",
      )}
    />
  ) : (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full transition-colors duration-200",
        compact ? "h-9 w-9" : "h-[41px] w-[41px]",
        isProfileActive ? "bg-[#EF8759]/12" : "bg-neutral-100/95",
      )}
    >
      <NavUserIcon
        className={cn(
          "transition-colors duration-200",
          compact ? "h-[22px] w-[22px]" : "h-[26px] w-[26px]",
          isProfileActive ? "text-[#EF8759]" : "text-neutral-500",
        )}
      />
    </span>
  );

  const triggerClass = trigger?.className ?? getNavIconButtonClassName({
    isActive: isProfileActive,
    size,
    chrome,
    variant,
  });

  if (user === undefined && !trigger) {
    return (
      <div className={triggerClass} aria-hidden>
        <span
          className={cn(
            "animate-pulse rounded-full bg-neutral-200/90",
            bare ? "h-5 w-5" : compact ? "h-4 w-4" : "h-5 w-5",
          )}
        />
      </div>
    );
  }

  const wrapper = trigger ? "relative flex flex-1" : "relative flex shrink-0 items-center justify-center";

  if (!user) {
    return (
      <div className={wrapper}>
        <button
          type="button"
          aria-label="Войти или зарегистрироваться"
          aria-haspopup="dialog"
          aria-expanded={guestAuthOpen}
          className={triggerClass}
          onClick={() => setGuestAuthOpen(true)}
        >
          {inner}
          {showBadge && (
            <span
              className={cn(
                "absolute -right-0.5 -top-0.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#EF8759] px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-2",
                chrome === "dark" ? "ring-neutral-900/95" : "ring-white/90",
              )}
              aria-hidden
            >
              {profileBadgeCount > 9 ? "9+" : profileBadgeCount}
            </span>
          )}
        </button>
        <DefaultAuthModal
          open={guestAuthOpen}
          onOpenChange={setGuestAuthOpen}
          nextHref={currentPath}
          authEntryPoint="profile"
          dialogTitle="Вход в mamaGo"
          title="Вход в mamaGo"
          subtitle="Планируйте лучшее время с детьми"
          onAuthSuccess={() => {
            setGuestAuthOpen(false);
            notifyAuthStateChanged();
          }}
        />
      </div>
    );
  }

  const isBusinessPartner = resolveHasBusinessProfile({
    role: user.role,
    hasApprovedBusinessProfile: user.hasApprovedBusinessProfile,
  });

  return (
    <div className={wrapper}>
      <button
        type="button"
        aria-label="Мой аккаунт"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={triggerClass}
        onClick={() => onOpenChange(true)}
      >
        {inner}
        {showBadge && (
          <span
            className={cn(
              "absolute -right-0.5 -top-0.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#EF8759] px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-2",
              chrome === "dark" ? "ring-neutral-900/95" : "ring-white/90",
            )}
            aria-hidden
          >
            {profileBadgeCount > 9 ? "9+" : profileBadgeCount}
          </span>
        )}
      </button>
      <MobileMenuSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Профиль"
      >
        <ProfileMenuContent
          mode={hydrated ? mode : "personal"}
          user={user}
          onNavigate={() => onOpenChange(false)}
          hasBusinessProfile={isBusinessPartner}
          businessBalanceBYN={user.businessBalanceBYN}
          sheetLayout
          {...handlers}
        />
      </MobileMenuSheet>
    </div>
  );
}
