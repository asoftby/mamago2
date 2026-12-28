"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, LayoutDashboard, LifeBuoy, Shield } from "lucide-react";
import { BOTTOM_BAR, BOTTOM_ICON, BOTTOM_TAB } from "@/components/mobile/bottomBar";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { hidesBusinessBottomBar } from "@/lib/business/navigation";
import { buildCurrentBrowserCompatibleDestination } from "@/lib/routing/clientNavigation";
import { adminPath } from "@/lib/routing/surface";
import { cn } from "@/lib/utils";
import { AdminSidebar, normalizeAdminNavPath, type AdminSidebarProps } from "./AdminSidebar";
import { useSupportUnreadCount } from "./useSupportUnreadCount";

const TAB = cn(BOTTOM_TAB, "focus-visible:ring-[#433E39]");
const ACTIVE = "text-[#141210] font-semibold";

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -right-3 -top-1 min-w-[18px] rounded-full bg-red-500 px-1 text-center text-[11px] font-semibold leading-[18px] text-white" aria-label={`Требуют ответа: ${count}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Нижняя панель админки на телефоне — того же вида, что в кабинете бизнеса. */
export function AdminBottomNav(props: Omit<AdminSidebarProps, "variant" | "onNavigate">) {
  const pathname = usePathname() ?? "";
  const support = useSupportUnreadCount();
  const [open, setOpen] = useState(false);

  if (hidesBusinessBottomBar(pathname)) return null;

  const path = normalizeAdminNavPath(pathname);
  const tabs = [
    { href: adminPath(""), label: "Главная", icon: LayoutDashboard, active: path === "/", badge: 0 },
    { href: adminPath("/moderation/queue"), label: "Модерация", icon: Shield, active: path.startsWith("/moderation/"), badge: props.moderationCounts.queueTotal },
    { href: adminPath("/support"), label: "Поддержка", icon: LifeBuoy, active: path === "/support" || path.startsWith("/support/"), badge: support },
  ];

  return (
    <>
      <nav aria-label="Основные разделы" data-biz-bottom-bar className={BOTTOM_BAR}>
        {tabs.map(({ href, label, icon: Icon, active, badge }) => (
          <Link key={href} href={buildCurrentBrowserCompatibleDestination(href)} suppressHydrationWarning
            aria-current={active ? "page" : undefined} className={cn(TAB, active && ACTIVE)}>
            <span className="relative"><Icon className={BOTTOM_ICON} aria-hidden /><Badge count={badge} /></span>
            {label}
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
          className={cn(TAB, !tabs.some((tab) => tab.active) && ACTIVE)}>
          <Ellipsis className={BOTTOM_ICON} aria-hidden />
          Ещё
        </button>
      </nav>

      <BottomSheet open={open} onOpenChange={setOpen} title="Ещё" hideTitle height="auto" className="max-h-[85dvh]">
        <AdminSidebar {...props} variant="sheet" onNavigate={() => setOpen(false)} />
      </BottomSheet>
    </>
  );
}
