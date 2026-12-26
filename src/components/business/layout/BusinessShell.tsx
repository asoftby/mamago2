import { ProfileUserProvider } from "@/components/account/ProfileUserContext";
import type { AccountMenuUser } from "@/lib/account/types";
import { NotificationSurfaceBootstrap } from "@/features/notifications/NotificationSurfaceBootstrap";
import { BusinessCabinetNav } from "./BusinessCabinetNav";
import { BusinessHeader } from "./BusinessHeader";
import { BusinessSidebar } from "./BusinessSidebar";
import type { BuildInfo } from "@/lib/system/buildInfo";

interface BusinessShellProps {
  canBill?: boolean;
  children: React.ReactNode;
  user: AccountMenuUser;
  buildInfo: BuildInfo;
}

export function BusinessShell({ canBill, children, user, buildInfo }: BusinessShellProps) {
  return (
    <div className="biz-cabinet min-h-dvh bg-white">
      <NotificationSurfaceBootstrap surface="business" />
      <BusinessHeader canBill={canBill} user={user} buildInfo={buildInfo} />

      {/* Two-column layout: Sidebar + Content */}
      <div className="flex min-h-[calc(100dvh-4rem)]">
        {/* Left Sidebar - hidden on mobile */}
        <div className="hidden lg:flex lg:flex-col self-stretch">
          <BusinessSidebar canBill={canBill} buildInfo={buildInfo} />
        </div>

        {/* Right Content Area */}
        <main className="min-w-0 flex-1 w-full px-4 py-5 sm:px-6 sm:py-6 lg:w-auto lg:px-8">
          <div className="mx-auto w-full min-w-0 max-w-[1380px] space-y-6">
            <BusinessCabinetNav />
            <ProfileUserProvider user={{ ...user, canBill }}>{children}</ProfileUserProvider>
          </div>
        </main>
      </div>
    </div>
  );
}
