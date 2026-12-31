"use client";

import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { SidebarItem } from "@/components/shared/sidebar/SidebarItem";
import { SidebarPublicSiteEntry } from "@/components/shared/sidebar/SidebarPublicSiteEntry";
import { SidebarGroup } from "@/components/shared/sidebar/SidebarGroup";
import { SidebarSubItem } from "@/components/shared/sidebar/SidebarSubItem";
import {
  BUSINESS_BOOKINGS_HREF,
  BUSINESS_DASHBOARD_HREF,
  BUSINESS_DIRECT_HREF,
  BUSINESS_PROFILE_HREFS,
  BUSINESS_REVIEWS_HREF,
  BUSINESS_TAB_HREFS,
  businessNavigation,
  matchesBusinessPath,
  toBusinessPathname,
} from "@/lib/business/navigation";
import { useBusinessMenuBadges } from "./BusinessMenuBadges";
import type { BuildInfo } from "@/lib/system/buildInfo";

interface BusinessSidebarProps {
  canBill?: boolean;
  onNavigate?: () => void;
  /** Шторка «Ещё»: только то, чего нет в нижней панели и в профиле. */
  variant?: "sidebar" | "sheet";
  buildInfo?: BuildInfo;
}

export function BusinessSidebar({ canBill, onNavigate, variant = "sidebar", buildInfo }: BusinessSidebarProps) {
  const pathname = usePathname();
  const { bookings, messages, reviews } = useBusinessMenuBadges();
  const badges: Record<string, number> = {
    [BUSINESS_BOOKINGS_HREF]: bookings,
    [BUSINESS_DIRECT_HREF]: messages,
    [BUSINESS_REVIEWS_HREF]: reviews,
  };
  const divider = <div aria-hidden className="mx-4 my-1 border-t border-[#ECE6DD]" />;
  const businessPathname = toBusinessPathname(pathname);
  const matchesPath = (patterns: string[]) => matchesBusinessPath(pathname, patterns);
  const sheet = variant === "sheet";
  const publicSite = (
    <SidebarPublicSiteEntry
      onNavigate={onNavigate}
      separatorClassName={sheet ? "mt-1 mb-0 border-b-0 border-t border-[#ECE6DD]/80 pt-2 pb-0" : "border-[#ECE6DD]/80"}
      chromeTone="business"
    />
  );

  const releaseVersion = buildInfo?.currentReleaseVersion ?? buildInfo?.appVersion ?? null;
  // Prefer immutable image BUILD_ID (номер сборки), then short git SHA from getBuildInfo().
  const buildLabel =
    buildInfo?.buildId ??
    buildInfo?.commitShortSha ??
    (releaseVersion ? `v${releaseVersion}` : null);

  return (
    <aside className={sheet ? "w-full" : "w-full lg:w-[248px] h-full border-r border-[#ECE6DD]/80 bg-white/75 backdrop-blur flex flex-col"}>
      <nav className={sheet ? "flex flex-col gap-1 px-4 pb-4" : "sticky top-16 flex flex-col gap-1.5 p-4 flex-1"}>
        {sheet ? null : publicSite}
        {businessNavigation
          .flatMap((item) => {
            if (sheet && item.type === "item" && (BUSINESS_TAB_HREFS.includes(item.href) || BUSINESS_PROFILE_HREFS.includes(item.href))) return [];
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
              {item.sectionStart && !(sheet && index === 0) ? divider : null}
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
            {item.sectionStart && !(sheet && index === 0) ? divider : null}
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

        {sheet ? publicSite : null}

        {!sheet && buildLabel ? (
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
