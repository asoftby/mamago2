"use client";

import { useState } from "react";
import { useSupportUnreadCount } from "./useSupportUnreadCount";
import { usePathname } from "next/navigation";
import { SidebarItem } from "@/components/shared/sidebar/SidebarItem";
import { SidebarPublicSiteEntry } from "@/components/shared/sidebar/SidebarPublicSiteEntry";
import { SidebarGroup } from "@/components/shared/sidebar/SidebarGroup";
import { SidebarSubItem } from "@/components/shared/sidebar/SidebarSubItem";
import {
  ADMIN_SIDEBAR_CONFIG,
  type AdminSidebarNavItem,
  type AdminSidebarGroup,
} from "@/lib/admin/adminSidebarConfig";
import type { ModerationNavCounts, } from "@/lib/admin/moderationSidebarConfig";
import type { AdminNavMatchRule } from "@/lib/admin/adminSidebarTypes";
import { ADMIN_PATH_PREFIX } from "@/lib/routing/surface";
import type { BuildInfo } from "@/lib/system/buildInfo";

export interface AdminSidebarProps {
  /** `sheet` — окно «Ещё» на телефоне: без «Панели», она есть в нижней панели. */
  variant?: "sidebar" | "sheet";
  onNavigate?: () => void;
  moderationCounts: ModerationNavCounts;
  b2bPendingVerificationCount?: number;
  importPendingReviewCount?: number;
  reviewsPendingCount?: number;
  buildInfo?: BuildInfo;
  role?: "ADMIN" | "MODERATOR";
}

// ─── Active-route helpers ─────────────────────────────────────────────────────

export function normalizeAdminNavPath(path: string | null | undefined): string {
  if (!path) return "/";
  if (path === ADMIN_PATH_PREFIX) return "/";
  if (path.startsWith(`${ADMIN_PATH_PREFIX}/`)) {
    return path.slice(ADMIN_PATH_PREFIX.length) || "/";
  }
  return path;
}

function matchesRule(pathname: string, rule: AdminNavMatchRule): boolean {
  const normalizedPathname = normalizeAdminNavPath(pathname);
  const normalizedRuleValue = normalizeAdminNavPath(rule.value);
  if (rule.type === "exact") return normalizedPathname === normalizedRuleValue;
  // Segment-safe prefix: /admin/orders matches /admin/orders/abc but NOT /admin/orders-settings
  return (
    normalizedPathname === normalizedRuleValue ||
    normalizedPathname.startsWith(`${normalizedRuleValue}/`)
  );
}

/** Returns true if the given nav item is "active" for the current pathname. */
function isNavItemActive(pathname: string, item: AdminSidebarNavItem): boolean {
  if (item.matchers?.length) {
    return item.matchers.some((rule) => matchesRule(pathname, rule));
  }
  // Fallback: segment-safe prefix match on href
  const normalizedPathname = normalizeAdminNavPath(pathname);
  const normalizedHref = normalizeAdminNavPath(item.href);
  return (
    normalizedPathname === normalizedHref ||
    normalizedPathname.startsWith(`${normalizedHref}/`)
  );
}

/** True when entry is a group without its own href (AdminSidebarGroup). */
function isGroupEntry(entry: AdminSidebarNavItem | AdminSidebarGroup): entry is AdminSidebarGroup {
  return !("href" in entry);
}

/** Активен сам пункт или любой вложенный в него. */
function isDeepActive(pathname: string, item: AdminSidebarNavItem): boolean {
  if (item.children?.length) return item.children.some((child) => isDeepActive(pathname, child));
  return isNavItemActive(pathname, item);
}

/** Id of the top-level entry that holds the current page. */
function findActiveGroupId(pathname: string): string | null {
  const entry = ADMIN_SIDEBAR_CONFIG.find((item) => item.children?.some((child) => isDeepActive(pathname, child)));
  return entry?.id ?? null;
}

/** True when any descendant nav item has a non-zero badge count. */
function hasPendingInChildren(
  children: AdminSidebarNavItem[],
  getBadgeCount: (key?: string) => number | undefined,
): boolean {
  return children.some((child) => {
    const count = getBadgeCount(child.badgeCountKey);
    if (count !== undefined && count > 0) return true;
    if (child.children?.length) {
      return hasPendingInChildren(child.children, getBadgeCount);
    }
    return false;
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

export function AdminSidebar({
  onNavigate,
  moderationCounts,
  b2bPendingVerificationCount = 0,
  importPendingReviewCount = 0,
  reviewsPendingCount = 0,
  buildInfo,
  role,
  variant = "sidebar",
}: AdminSidebarProps) {
  const pathname = usePathname();
  const supportUnreadCount = useSupportUnreadCount();
  const sheet = variant === "sheet";
  const tone = sheet ? "business" : "admin";
  const publicSite = (
    <SidebarPublicSiteEntry
      onNavigate={onNavigate}
      chromeTone={sheet ? "business" : "default"}
      separatorClassName={sheet ? "mt-1 mb-0 border-b-0 border-t border-[#ECE6DD]/80 pt-2 pb-0" : undefined}
    />
  );

  const getBadgeCount = (key?: string): number | undefined => {
    if (!key) return undefined;
    const counts: Record<string, number> = {
      queueTotal: moderationCounts.queueTotal,
      b2bPendingVerificationCount,
      importPendingReviewCount,
      reviewsPendingCount,
      supportUnreadCount,
    };
    return counts[key];
  };

  // ── Accordion state ─────────────────────────────────────────────────────────
  const derivedGroupId = findActiveGroupId(pathname);
  const [sidebarState, setSidebarState] = useState<{
    pathname: string;
    openSection: string | null;
  }>({
    pathname,
    openSection: derivedGroupId,
  });
  const openSection =
    sidebarState.pathname === pathname ? sidebarState.openSection : derivedGroupId;

  function toggleSection(id: string) {
    setSidebarState((prev) => {
      const currentOpenSection =
        prev.pathname === pathname ? prev.openSection : derivedGroupId;
      if (currentOpenSection === id && id === derivedGroupId) {
        return { pathname, openSection: id };
      }
      return {
        pathname,
        openSection: currentOpenSection === id ? null : id,
      };
    });
  }

  // ── Render helpers ──────────────────────────────────────────────────────────

  /** Render a single nav item (may recurse for nested children). */
  const renderNavItem = (item: AdminSidebarNavItem, level = 0) => {
    if (item.adminOnly && role !== "ADMIN") return null;
    const active = isDeepActive(pathname, item);

    if (item.children?.length) {
      // Вложенная группа раскрывается сама по себе и не закрывает верхнюю.
      return (
        <div key={item.id} className="ml-7">
          <SidebarGroup
            icon={item.icon!}
            label={item.label}
            sidebarVariant={tone}
            isActive={active}
            defaultOpen={active}
            hasAttention={hasPendingInChildren(item.children, getBadgeCount)}
          >
            {item.children.map((child) => renderNavItem(child, level + 1))}
          </SidebarGroup>
        </div>
      );
    }

    if (level > 0 || !item.icon) {
      return (
        <SidebarSubItem
          key={item.id}
          href={item.href}
          label={item.label}
          isActive={active}
          sidebarVariant={tone}
          onClick={onNavigate}
          count={getBadgeCount(item.badgeCountKey)}
        />
      );
    }

    // Top-level standalone item with its own icon
    const count = getBadgeCount(item.badgeCountKey);
    return (
      <SidebarItem
        key={item.id}
        href={item.href}
        icon={item.icon}
        label={item.label}
        isActive={active}
        sidebarVariant={tone}
        onClick={onNavigate}
        hasAttention={count !== undefined && count > 0}
      />
    );
  };

  return (
    <aside className={sheet ? "w-full" : "w-full lg:w-[260px] bg-white flex flex-col"}>
      <nav className={sheet ? "flex flex-col gap-1 px-4 pb-4" : "flex flex-col gap-1.5 p-4 flex-1"}>
        {sheet ? null : publicSite}

        {ADMIN_SIDEBAR_CONFIG.filter((entry) => !(sheet && entry.id === "main")).map((entry) =>
          isGroupEntry(entry) ? (
            <SidebarGroup
              key={entry.id}
              icon={entry.icon}
              label={entry.label}
              sidebarVariant={tone}
              isActive={entry.children.some((child) => isDeepActive(pathname, child))}
              isOpen={openSection === entry.id}
              onToggle={() => toggleSection(entry.id)}
              hasAttention={hasPendingInChildren(entry.children, getBadgeCount)}
            >
              {entry.children.map((child) => renderNavItem(child, 1))}
            </SidebarGroup>
          ) : (
            renderNavItem(entry)
          ),
        )}
        {sheet ? publicSite : null}
      </nav>
      {buildInfo && !sheet && (
        <div className="px-4 pb-4 pt-2 text-center">
          <span className="font-mono text-[10px] text-gray-400">
            {(() => {
              const ver = buildInfo.currentReleaseVersion ?? buildInfo.appVersion;
              return buildInfo.commitShortSha ? `v${ver} · ${buildInfo.commitShortSha}` : `v${ver}`;
            })()}
          </span>
        </div>
      )}
    </aside>
  );
}
