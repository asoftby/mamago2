"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { buildAdminPath } from "@/lib/routing/surface";
import { Button } from "@/components/ui/button";
import { CreatePublicationQuickMenu } from "@/components/shared/CreatePublicationQuickMenu";
import { HEADER_CHROME_ICON_BUTTON_CLASS } from "@/components/site/header/headerIconButtonClass";
import { cn } from "@/lib/utils";
import { NotificationsDropdown } from "@/components/site/header/NotificationsDropdown";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAccountMode } from "@/contexts/AccountModeContext";
import { AccountDropdown } from "@/components/account/AccountDropdown";
import { buildAdminAccountModel } from "@/lib/account/accountMenuBuilders";
import { accountProfileTriggerLetter } from "@/lib/account/userInitials";
import { useHydrated } from "@/hooks/use-hydrated";
import { navigateToSurface } from "@/lib/routing/clientNavigation";
import { useRouter } from "next/navigation";

interface AdminHeaderProps {
  userEmail?: string;
  /** Как в личном кабинете: из профиля пользователя, иначе показываем префикс email */
  userDisplayName?: string | null;
  hasApprovedBusinessProfile?: boolean;
}

export function AdminHeader({
  userEmail,
  userDisplayName,
  hasApprovedBusinessProfile = false,
}: AdminHeaderProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const router = useRouter();
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const { goToPersonalAccount, goToBusinessAccount } = useAccountMode();
  const hydrated = useHydrated();

  const profileLetter = accountProfileTriggerLetter(userDisplayName, userEmail);

  const profileModel = useMemo(
    () =>
      buildAdminAccountModel({
        userEmail: userEmail ?? "",
        userDisplayName,
        initials: profileLetter,
        goToPersonalAccount,
        goToAdminHome: () =>
          navigateToSurface(router, {
            targetSurface: "admin",
            targetPath: "/",
          }),
        goToBusinessAccount: hasApprovedBusinessProfile
          ? () => goToBusinessAccount(true)
          : undefined,
        onNavigate: () => setProfileOpen(false),
      }),
    [
      userEmail,
      userDisplayName,
      profileLetter,
      router,
      goToPersonalAccount,
      goToBusinessAccount,
      hasApprovedBusinessProfile,
    ],
  );

  const profileTrigger = (
    <span className="flex h-full w-full items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-700">
      {profileLetter}
    </span>
  );

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-gray-200 bg-white">
        <div className="flex h-16 lg:h-16 items-center gap-3 sm:gap-4 px-4 lg:px-6 min-w-0">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-base lg:text-lg font-semibold text-gray-900">
              <span className="hidden sm:inline">mamaGo Admin</span>
              <span className="sm:hidden">Admin</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
            {hydrated ? (
              <>
                <CreatePublicationQuickMenu />
                <NotificationsDropdown
                  context="admin"
                  triggerClassName={HEADER_CHROME_ICON_BUTTON_CLASS}
                />

                {isMobile ? (
                  <Link href={buildAdminPath("/profile")} className={cn("flex items-center justify-center overflow-hidden", HEADER_CHROME_ICON_BUTTON_CLASS)} aria-label="Профиль">
                    {profileTrigger}
                  </Link>
                ) : (
                  <AccountDropdown
                    open={profileOpen}
                    onOpenChange={setProfileOpen}
                    narrow={false}
                    chromeTone="admin"
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={cn(
                          HEADER_CHROME_ICON_BUTTON_CLASS,
                          "overflow-hidden p-0",
                        )}
                        aria-label="Мой аккаунт"
                        aria-expanded={profileOpen}
                        aria-haspopup="dialog"
                      >
                        {profileTrigger}
                      </Button>
                    }
                    {...profileModel}
                  />
                )}
              </>
            ) : (
              <div
                className="flex shrink-0 items-center gap-1.5 md:gap-2"
                aria-hidden
              >
                <span
                  className={cn(HEADER_CHROME_ICON_BUTTON_CLASS, "block animate-pulse")}
                />
                <span
                  className={cn(HEADER_CHROME_ICON_BUTTON_CLASS, "block animate-pulse")}
                />
                <span
                  className={cn(HEADER_CHROME_ICON_BUTTON_CLASS, "block animate-pulse")}
                />
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
