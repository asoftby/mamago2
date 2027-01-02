"use client";

import { useState } from "react";
import Link from "next/link";
import { useNarrowViewport } from "@/hooks/useNarrowViewport";
import { Button } from "@/components/ui/button";
import { CreatePublicationQuickMenu } from "@/components/shared/CreatePublicationQuickMenu";
import { NotificationsDropdown } from "@/components/site/header/NotificationsDropdown";
import { ProfileDropdown } from "@/components/site/header/ProfileDropdown";
import type { AccountMenuUser } from "@/lib/account/types";
import { BUSINESS_CHROME_AVATAR_FALLBACK_INNER } from "@/components/account/accountDropdownTokens";
import { HEADER_CHROME_ICON_BUTTON_CLASS } from "@/components/site/header/headerIconButtonClass";
import { CompanySwitcher, type CabinetCompanies } from "./CompanySwitcher";
import { useAccountMode } from "@/contexts/AccountModeContext";
import { cn } from "@/lib/utils";
import { resolveHasBusinessProfile } from "@/lib/account/isBusinessAccountRole";
import { useProfileDropdownHandlers } from "@/lib/account/useProfileDropdownHandlers";
import { buildBusinessPath } from "@/lib/routing/surface";
import { accountProfileTriggerLetter } from "@/lib/account/userInitials";

interface BusinessHeaderProps {
  user: AccountMenuUser;
  companies?: CabinetCompanies;
}

export function BusinessHeader({ user, companies }: BusinessHeaderProps) {
  const narrow = useNarrowViewport();
  const { mode, hydrated } = useAccountMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handlers = useProfileDropdownHandlers({
    user,
    loggingOut,
    setLoggingOut,
    closeMenu: () => setMenuOpen(false),
  });

  const triggerLetter = accountProfileTriggerLetter(user.displayName, user.email);
  const isBusinessPartner = resolveHasBusinessProfile({
    role: user.role,
    hasApprovedBusinessProfile: user.hasApprovedBusinessProfile,
  });
  const notificationContext = !hydrated ? "business" : mode === "personal" ? "user" : "business";

  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(HEADER_CHROME_ICON_BUTTON_CLASS, "overflow-hidden p-0")}
      aria-label="Меню аккаунта"
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
    >
      <span className={BUSINESS_CHROME_AVATAR_FALLBACK_INNER}>
        {triggerLetter}
      </span>
    </Button>
  );

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-[#ECE6DD]/80 bg-white/90 backdrop-blur">
        <div className="flex h-16 items-center gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {companies ? <CompanySwitcher companies={companies} /> : (
              <span className="truncate text-base lg:text-lg font-semibold tracking-tight text-[#141210]">
                mamaGo Business
              </span>
            )}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div data-business-tour-target="create-header">
              <CreatePublicationQuickMenu publicationMode="business" />
            </div>
            <div data-business-tour-target="notifications">
              <NotificationsDropdown
                context={notificationContext}
                triggerClassName={cn("inline-flex", HEADER_CHROME_ICON_BUTTON_CLASS)}
              />
            </div>
            {narrow ? (
              <Link href={buildBusinessPath("/profile")} className={cn("flex items-center justify-center overflow-hidden", HEADER_CHROME_ICON_BUTTON_CLASS)} aria-label="Профиль">
                <span className={BUSINESS_CHROME_AVATAR_FALLBACK_INNER}>{triggerLetter}</span>
              </Link>
            ) : (
              <ProfileDropdown
                mode="business"
                user={user}
                open={menuOpen}
                onOpenChange={setMenuOpen}
                narrow={false}
                trigger={trigger}
                onNavigate={() => setMenuOpen(false)}
                hasBusinessProfile={isBusinessPartner}
                businessBalanceBYN={user.businessBalanceBYN}
                {...handlers}
              />
            )}
          </div>
        </div>
      </header>

    </>
  );
}
