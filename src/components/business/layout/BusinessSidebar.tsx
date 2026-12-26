"use client";

import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { SidebarItem } from "@/components/shared/sidebar/SidebarItem";
import { SidebarPublicSiteEntry } from "@/components/shared/sidebar/SidebarPublicSiteEntry";
import { SidebarGroup } from "@/components/shared/sidebar/SidebarGroup";
import { SidebarSubItem } from "@/components/shared/sidebar/SidebarSubItem";
import { useBookingsMenuBadge } from "@/components/business/bookings/useBookingsMenuBadge";
import {
  BUSINESS_BOOKINGS_HREF,
  BUSINESS_DASHBOARD_HREF,
  BUSINESS_DIRECT_HREF,
  BUSINESS_REVIEWS_HREF,
  businessNavigation,
} from "@/lib/business/navigation";
import { useMenuBadges } from "./useMenuBadges";
import type { BuildInfo } from "@/lib/system/buildInfo";

interface BusinessSidebarProps {
  canBill?: boolean;
  onNavigate?: () => void;
  /** В bottomsheet убираем sticky top-16 */
  variant?: "sidebar" | "sheet";
  buildInfo?: BuildInfo;
}

export function BusinessSidebar({ canBill, onNavigate, variant = "sidebar", buildInfo }: BusinessSidebarProps) {
  const pathname = usePathname();
  const bookingsBadge = useBookingsMenuBadge();
  const { messages, reviews } = useMenuBadges();
  const badges: Record<string, number> = {
    [BUSINESS_BOOKINGS_HREF]: bookingsBadge,
    [BUSINESS_DIRECT_HREF]: messages,
    [BUSINESS_REVIEWS_HREF]: reviews,
  };
  const divider = <div aria-hidden className="mx-4 my-1 border-t border-[#ECE6DD]" />;
  const businessPathname =
    pathname === "/business" || pathname.startsWith("/business/")
      ? pathname
      : pathname === "/"
        ? "/business/"
        : `/business${pathname}`;

  const matchesPath = (patterns: string[]) =>
    patterns.some((pattern) =>
      businessPathname === pattern || businessPathname.startsWith(`${pattern}/`)
    );

  const releaseVersion = buildInfo?.currentReleaseVersion ?? buildInfo?.appVersion ?? null;
  // Prefer immutable image BUILD_ID (номер сборки), then short git SHA from getBuildInfo().
  const buildLabel =
    buildInfo?.buildId ??
    buildInfo?.commitShortSha ??
    (releaseVersion ? `v${releaseVersion}` : null);

  return (
    <aside className="w-full lg:w-[248px] h-full border-r border-[#ECE6DD]/80 bg-white/75 backdrop-blur flex flex-col">
      <nav className={variant === "sheet" ? "flex flex-col gap-1.5 p-4 flex-1" : "sticky top-16 flex flex-col gap-1.5 p-4 flex-1"}>
        <SidebarPublicSiteEntry
          onNavigate={onNavigate}
          separatorClassName="border-[#ECE6DD]/80"
          chromeTone="business"
        />
        {businessNavigation
          .flatMap((item) => {
            if (item.type === "item" && item.href.includes("/billing")) {
              return canBill ? [item] : [];
            }
            return [item];
          })
          .map((item, index) => {
          if (item.type === "item") {
            const patterns = item.match ?? [item.href];
            return (
              <Fragment key={`${item.href}:${item.label}:${index}`}>
              {item.sectionStart ? divider : null}
              <div data-business-tour-target={item.href === BUSINESS_DASHBOARD_HREF ? "dashboard" : undefined}>
              <SidebarItem
                href={item.href}
                icon={item.icon}
                label={item.label}
                isActive={
                  item.href === BUSINESS_DASHBOARD_HREF
                    ? businessPathname === item.href || businessPathname === "/business/"
                    : matchesPath(patterns)
                }
                sidebarVariant="business"
                onClick={onNavigate}
                badgeCount={badges[item.href] ?? 0}
              />
              </div>
              </Fragment>
            );
          }

          const groupPatterns = item.match ?? item.children.map((child) => child.href);
          const defaultOpen = matchesPath(groupPatterns);
          const isGroupActive = defaultOpen;

          return (
            <Fragment key={item.label}>
            {item.sectionStart ? divider : null}
            <SidebarGroup
              icon={item.icon}
              label={item.label}
              sidebarVariant="business"
              defaultOpen={defaultOpen}
              isActive={isGroupActive}
            >
              {item.children.map((child, childIndex) => (
                <SidebarSubItem
                  key={`${child.href}:${child.label}:${childIndex}`}
                  href={child.href}
                  label={child.label}
                  isActive={
                    businessPathname === child.href ||
                    businessPathname.startsWith(`${child.href}/`)
                  }
                  sidebarVariant="business"
                  onClick={onNavigate}
                />
              ))}
            </SidebarGroup>
            </Fragment>
          );
        })}

        {buildLabel ? (
          <p
            className="mt-auto pt-4 text-center font-mono text-xs text-[#8B837A]"
            title={
              [
                buildInfo?.label,
                releaseVersion ? `v${releaseVersion}` : null,
                buildInfo?.buildId ? `BUILD_ID ${buildInfo.buildId}` : null,
                buildInfo?.commitSha,
              ]
                .filter(Boolean)
                .join(" · ") || undefined
            }
          >
            Сборка: {buildLabel}
          </p>
        ) : null}
      </nav>
    </aside>
  );
}
