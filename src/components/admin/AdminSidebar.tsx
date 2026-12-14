"use client";

import { useEffect, useState } from "react";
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

interface AdminSidebarProps {
  onNavigate?: () => void;
  moderationCounts: ModerationNavCounts;
  b2bPendingVerificationCount?: number;
  importPendingReviewCount?: number;
  reviewsPendingCount?: number;
  buildInfo?: BuildInfo;
  role?: "ADMIN" | "MODERATOR";
}

// ─── Active-route helpers ─────────────────────────────────────────────────────

function normalizeAdminNavPath(path: string | null | undefined): string {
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

/** Returns the children of a top-level config entry regardless of its type. */
function getTopLevelChildren(
  entry: AdminSidebarNavItem | AdminSidebarGroup,
): AdminSidebarNavItem[] {
  // AdminSidebarGroup has no `href`; both types carry `children`
  const children = (entry as AdminSidebarGroup).children;
  return Array.isArray(children) ? children : [];
}

/** True when entry is a group without its own href (AdminSidebarGroup). */
function isGroupEntry(entry: AdminSidebarNavItem | AdminSidebarGroup): entry is AdminSidebarGroup {
  return !("href" in entry);
}

/**
 * Determine which top-level entry should be open based on the current pathname.
 * Returns the entry's `id`, or null if no entry has an active child.
 */
function findActiveGroupId(pathname: string): string | null {
  for (const entry of ADMIN_SIDEBAR_CONFIG) {
    const children = getTopLevelChildren(entry);
    if (children.some((child) => isNavItemActive(pathname, child))) {
      return entry.id;
    }
  }
  return null;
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
}: AdminSidebarProps) {
  const pathname = usePathname();
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/support/unread-count", { cache: "no-store" });
        if (!response.ok) return;
        const data: { unreadCount?: number } = await response.json();
        if (active) setSupportUnreadCount(Math.max(0, data.unreadCount ?? 0));
      } catch {
        // An unavailable badge must not block admin navigation.
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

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
    const active = isNavItemActive(pathname, item);
    const childIsActive = item.children?.some((c) => isNavItemActive(pathname, c)) ?? false;

    if (item.children?.length) {
      return (
        <SidebarGroup
          key={item.id}
          icon={item.icon!}
          label={item.label}
          sidebarVariant="admin"
          isActive={active || childIsActive}
          isOpen={openSection === item.id}
          onToggle={() => toggleSection(item.id)}
          hasAttention={hasPendingInChildren(item.children, getBadgeCount)}
        >
          {item.children.map((child) => renderNavItem(child, level + 1))}
        </SidebarGroup>
      );
    }

    if (level > 0 || !item.icon) {
      return (
        <SidebarSubItem
          key={item.id}
          href={item.href}
          label={item.label}
          isActive={active}
          sidebarVariant="admin"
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
        sidebarVariant="admin"
        onClick={onNavigate}
        hasAttention={count !== undefined && count > 0}
      />
    );
  };

  return (
    <aside className="w-full lg:w-[260px] bg-white flex flex-col">
      <nav className="flex flex-col gap-1.5 p-4 flex-1">
        <SidebarPublicSiteEntry onNavigate={onNavigate} />

        {ADMIN_SIDEBAR_CONFIG.filter((entry) => entry.id !== "security" || role === "ADMIN").map((entry) => {
          if (isGroupEntry(entry)) {
            // AdminSidebarGroup — collapsible with no own href
            const groupHasActive = getTopLevelChildren(entry).some((child) =>
              isNavItemActive(pathname, child)
            );
            return (
              <SidebarGroup
                key={entry.id}
                icon={entry.icon}
                label={entry.label}
                sidebarVariant="admin"
                isActive={groupHasActive}
                isOpen={openSection === entry.id}
                onToggle={() => toggleSection(entry.id)}
                hasAttention={hasPendingInChildren(entry.children, getBadgeCount)}
              >
                {entry.children.map((child) => renderNavItem(child))}
              </SidebarGroup>
            );
          }

          // AdminSidebarNavItem — standalone or with nested children
          return renderNavItem(entry as AdminSidebarNavItem);
        })}
      </nav>
      {buildInfo && (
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
